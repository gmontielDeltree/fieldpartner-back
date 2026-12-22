import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { IdempotencyRequest, runIdempotent } from '../../common/idempotency/idempotency';
import { ActivityStatus, ActivityType, InOutDirection, NumeratorType, Prisma, StockItemType, WithdrawalOrderType, WithdrawalState } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { NumeratorRepository } from '../../numerator/numerator.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { PlannedChange, StockBusiness } from '../../stock/businessLogic/stock.business';
import { stockKeyOf } from '../../stock/businessLogic/stock.rules';
import { WithdrawalOrderBusiness } from '../../withdrawal-order/businessLogic/withdrawal-order.business';
import { ActivityRepository, LockedActivityCycle } from '../activity.repository';
import { CreateActivityDto, UpdateActivityDto } from '../dto/activity-input.dto';
import { ActivityRow } from '../dto/activity.dto';
import { ExecuteActivityDto, ExecutionSupplyDto } from '../dto/execute-activity.dto';
import {
  LABOR_LABEL,
  OrderHeader,
  assertCampaignOpen,
  assertNotExecuted,
  assertOrderUntouched,
  assertSingleHarvest,
  orderItemsOf,
  sameOrder,
} from './activity.rules';
import { createData, day, executionSupplyRow, headerOf, serviceRow, sowingRow, supplyRow, totalOf, vehicleRow } from './activity-data';
import { assertExecutable, assertHarvestData, assertSuppliesWithDeposit, harvestKg, stockAmounts } from './execution.rules';
import { CropCycleBusiness } from './crop-cycle.business';

type Tx = Prisma.TransactionClient;

const badRequest = (code: BusinessErrorCode, message: string) => new BusinessException(code, message, HttpStatus.BAD_REQUEST);
const invalidReference = (label: string, details?: unknown) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST, details);

const ids = (values: (string | null | undefined)[]) => [...new Set(values.map((v) => (v ?? '').trim()).filter(Boolean))];

/** Reason of the withdrawal order of a scheduled labor (as the legacy agenda wrote it). */
export const ACTIVITY_ORDER_REASON = 'Reserva de stock';

/** Movement type of the execution: the supplies' outflows and the harvest's income (`movement_types.name`, seed `mvt-labor`). */
export const LABOR_MOVEMENT_TYPE = 'Labores';
/** `stock_movements.sourceType` of the supplies used by an execution; `sourceId` is the execution id. */
export const EXECUTION_SOURCE = 'ACTIVITY_EXECUTION';
/** `stock_movements.sourceType` of the grain of a harvest; `sourceId` is the execution id. */
export const HARVEST_SOURCE = 'HARVEST';
const GRAIN_UNIT = 'kg';

const num = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());
const pick = <T>(value: T | undefined, fallback: T) => (value !== undefined ? value : fallback);

/**
 * Labors of a crop cycle (KAN-76). One row from the plan to the execution. Each write is one
 * transaction: the labor locked (`FOR UPDATE`), then its cycle (single harvest per cycle), the
 * lines replaced whole when they come, the total recomputed and, for a SCHEDULED labor, its
 * withdrawal order (one per labor) re-done when what it reserves changes. A closed campaign is
 * read-only; an EXECUTED labor too.
 */
@Injectable()
export class ActivityBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivityRepository,
    private readonly cycles: CropCycleBusiness,
    private readonly orders: WithdrawalOrderBusiness,
    private readonly stock: StockBusiness,
    private readonly numerators: NumeratorRepository,
  ) {}

  /**
   * Numbers the printed work order of a labor, once (the legacy agenda kept `orden_trabajo` in the
   * labor): the number of its withdrawal order if it has one, else the next WORK_ORDER of the account.
   * Reprints keep it. It is only a document number: any state, also with the campaign closed.
   */
  async stampWorkOrder(id: string, accountId: string | undefined): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await this.activities.lock(id, accountId, tx);
      if (!locked) throw new NotFoundException(`Activity ${id} not found`);
      if (locked.workOrderNumber === null) {
        const order = locked.withdrawalOrderId ? await this.activities.orderNumberOf(locked.withdrawalOrderId, tx) : null;
        const workOrderNumber = order?.orderNumber ?? (await this.numerators.takeNext(locked.accountId, NumeratorType.WORK_ORDER, tx));
        await this.activities.update(id, { workOrderNumber, workOrderIssuedAt: new Date() }, tx);
      }
      return (await this.activities.findOne(id, undefined, tx)) as ActivityRow;
    });
  }

  async create(accountId: string, dto: CreateActivityDto): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const cycleId = await this.cycleIdOf(accountId, dto, tx);
      if (!cycleId) throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'La labor necesita su ciclo (cycleId o cycle)');
      const cycle = await this.openCycle(cycleId, accountId, tx);
      assertSingleHarvest(dto.type, await this.activities.othersOfCycle(cycle.id, null, tx));
      await this.assertReferences(accountId, dto, tx);
      const status = dto.status ?? ActivityStatus.PLANNED;
      // Born PLANNED = annual planning: part of the plan for good (scheduling it later keeps it there).
      const created = await this.activities.create(
        { ...createData(accountId, cycle.id, dto), status, inPlan: status === ActivityStatus.PLANNED },
        tx,
      );
      return this.syncReservation(accountId, created, null, tx);
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's labor is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateActivityDto): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.activities.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Activity ${id} not found`);
      assertNotExecuted(before);
      const current = await this.openCycle(before.cycleId, undefined, tx);
      const cycleId = (await this.cycleIdOf(before.accountId, dto, tx)) ?? before.cycleId;
      const moved = cycleId !== before.cycleId;
      const cycle = moved ? await this.openCycle(cycleId, before.accountId, tx) : current;
      const type = dto.type ?? before.type;
      if (type !== before.type || moved) assertSingleHarvest(type, await this.activities.othersOfCycle(cycle.id, id, tx));
      await this.assertReferences(before.accountId, dto, tx);

      const hectares = dto.hectares !== undefined ? dto.hectares : before.hectares;
      if (dto.sowing !== undefined || type !== ActivityType.SOWING) await this.activities.deleteSowing(id, tx);
      const updated = await this.activities.update(
        id,
        {
          ...headerOf(dto),
          ...(moved && { cycleId: cycle.id }),
          ...(dto.status && { status: dto.status }),
          ...(type === ActivityType.SOWING && dto.sowing && { sowing: { create: sowingRow(dto.sowing) } }),
          ...(dto.supplies && { supplies: { deleteMany: {}, create: dto.supplies.map((l, i) => supplyRow(l, i, hectares)) } }),
          ...(dto.services && { services: { deleteMany: {}, create: dto.services.map(serviceRow) } }),
          ...(dto.vehicles && { vehicles: { deleteMany: {}, create: dto.vehicles.map(vehicleRow) } }),
        },
        tx,
      );
      // The total follows the stored lines (those that came and those that stayed).
      const totalCost = totalOf(
        [...updated.supplies, ...updated.services].map((l) => ({ totalCost: new Prisma.Decimal(l.totalCost) })),
      );
      const totaled = totalCost.equals(updated.totalCost) ? updated : await this.activities.update(id, { totalCost }, tx);
      return this.syncReservation(before.accountId, totaled, before.withdrawalOrderId, tx);
    });
  }

  /** A PLANNED or SCHEDULED labor (with its lines; its order releases the reservation). An EXECUTED one stays (409). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.activities.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Activity ${id} not found`);
      assertNotExecuted(before);
      await this.openCycle(before.cycleId, undefined, tx);
      if (before.withdrawalOrderId) {
        const order = await this.orders.lockedOrder(tx, before.accountId, before.withdrawalOrderId);
        if (order) {
          assertOrderUntouched(order);
          await this.orders.removeWithin(tx, before.accountId, order.id);
        }
      }
      await this.activities.remove(id, tx);
    });
  }

  /**
   * Executes a SCHEDULED labor (KAN-76 phase 3), all or nothing in one transaction:
   *   - the execution and its real lines (what does not come is taken from the labor as scheduled);
   *   - the labor's withdrawal order COMPLETED, releasing what it still had reserved;
   *   - a "Labores" outflow per supply of what the order had not withdrawn already from that place
   *     (`sourceType` ACTIVITY_EXECUTION): the order's withdrawals already took their stock out;
   *   - a HARVEST brings the grain in: yield × ha × 1000 kg in the cycle's campaign + zafra + crop and
   *     the chosen deposit, the lot as origin (`sourceType` HARVEST);
   *   - the labor EXECUTED.
   * Without stock and without negative stock in the deposit, 409 INSUFFICIENT_STOCK and nothing is
   * written. Lock order: labor → cycle → order → stock.
   */
  async execute(
    id: string,
    accountId: string | undefined,
    userId: string | null,
    dto: ExecuteActivityDto,
    idem?: IdempotencyRequest,
  ): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await this.activities.lock(id, accountId, tx);
      if (!locked) throw new NotFoundException(`Activity ${id} not found`);
      // The key is claimed after the lock (its account is the labor's) and before the state check:
      // a repeat with the same key gets the first answer instead of 409 ACTIVITY_EXECUTED.
      return runIdempotent(tx, locked.accountId, idem, async () => {
      assertExecutable(locked);
      await this.openCycle(locked.cycleId, undefined, tx);
      const activity = (await this.activities.findOne(id, undefined, tx)) as ActivityRow;
      const context = await this.activities.executionContextOf(activity.cycleId, tx);

      const hectares = pick(dto.hectares, num(activity.hectares));
      const contractorId = pick(dto.contractorId, activity.contractorId);
      const engineerId = pick(dto.engineerId, activity.engineerId);
      const supplies: ExecutionSupplyDto[] =
        dto.supplies ??
        activity.supplies.map((l) => ({
          inputId: l.inputId,
          dosePerHa: l.dosePerHa.toNumber(),
          totalQuantity: l.totalQuantity.toNumber(),
          unitPrice: num(l.unitPrice),
          depositId: l.depositId ?? '',
          location: l.location,
          lotNumber: l.lotNumber,
        }));
      const services =
        dto.services ??
        activity.services.map((l) => ({ ...l, units: l.units.toNumber(), unitPrice: l.unitPrice.toNumber() }));
      const vehicles = dto.vehicles ?? activity.vehicles.map((l) => ({ vehicleId: l.vehicleId, hours: num(l.hours) }));

      assertSuppliesWithDeposit(supplies);
      assertHarvestData({ type: activity.type, cropId: context.cropId, hectares, harvestYield: dto.harvestYield, harvestDepositId: dto.harvestDepositId });
      await this.assertReferences(locked.accountId, { contractorId, engineerId, supplies, services, vehicles } as UpdateActivityDto, tx);
      const harvestDepositId = activity.type === ActivityType.HARVEST ? (dto.harvestDepositId ?? '').trim() : null;
      if (harvestDepositId && !(await this.activities.depositsOf(locked.accountId, [harvestDepositId], tx)).length) {
        throw invalidReference('El depósito de la cosecha');
      }
      const movementType = await this.activities.movementTypeByName(LABOR_MOVEMENT_TYPE, tx);
      if (!movementType) throw invalidReference(`El tipo de movimiento "${LABOR_MOVEMENT_TYPE}"`);

      // The order: what it already withdrew is not taken out again; the rest of its reservation is released.
      const order = locked.withdrawalOrderId ? await this.orders.lockedOrder(tx, locked.accountId, locked.withdrawalOrderId) : null;
      const date = day(dto.date) as Date;
      if (order && order.state !== WithdrawalState.COMPLETED) await this.orders.completeWithin(tx, locked.accountId, order, userId, date);

      const supplyRows = supplies.map((l, i) => executionSupplyRow(l, i, hectares));
      const amounts = stockAmounts(supplyRows, order?.items ?? []);
      const serviceRows = services.map(serviceRow);
      const kg = activity.type === ActivityType.HARVEST ? harvestKg(dto.harvestYield, hectares) : null;
      const execution = await this.activities.createExecution(
        {
          accountId: locked.accountId,
          activityId: id,
          date,
          startTime: dto.startTime ? new Date(dto.startTime) : null,
          endTime: dto.endTime ? new Date(dto.endTime) : null,
          hectares,
          contractorId: contractorId?.trim() || null,
          engineerId: engineerId?.trim() || null,
          comment: dto.comment?.trim() || null,
          temperatureMin: dto.temperatureMin ?? null,
          temperatureMax: dto.temperatureMax ?? null,
          humidityMin: dto.humidityMin ?? null,
          humidityMax: dto.humidityMax ?? null,
          windMin: dto.windMin ?? null,
          windMax: dto.windMax ?? null,
          harvestYield: kg ? (dto.harvestYield ?? null) : null,
          harvestMoisture: kg ? (dto.harvestMoisture ?? null) : null,
          harvestKg: kg,
          harvestDepositId,
          totalCost: totalOf([...supplyRows, ...serviceRows]),
          quick: dto.quick ?? false,
          userId,
          supplies: { create: supplyRows.map((row, i) => ({ ...row, stockAmount: amounts[i] })) },
          services: { create: serviceRows },
          vehicles: { create: vehicles.map(vehicleRow) },
        },
        tx,
      );

      const origin = { fieldId: context.lot.fieldId, lotId: context.lotId };
      const units = new Map(
        (await this.activities.inputUnitsOf([...new Set(supplyRows.map((r) => r.inputId))], tx)).map((i) => [i.id, i.unitMeasurement]),
      );
      const outflows: PlannedChange[] = [];
      for (const [i, row] of supplyRows.entries()) {
        if (!amounts[i].gt(0)) continue;
        const place = { inputId: row.inputId, depositId: row.depositId, location: row.location ?? '', nroLot: row.lotNumber ?? '' };
        outflows.push({
          key: await this.orders.stockKeyFor(locked.accountId, context.campaignId, place, tx),
          direction: InOutDirection.OUT,
          amount: amounts[i].toNumber(),
          unitMeasurement: units.get(row.inputId) ?? undefined,
          ...origin,
        });
      }
      const label = LABOR_LABEL[activity.type];
      if (outflows.length) {
        await this.stock.moveWithin(tx, locked.accountId, userId, outflows, {
          movementTypeId: movementType.id,
          operationDate: dto.date,
          detail: `Ejecución de ${label} del ${dto.date}`,
          sourceType: EXECUTION_SOURCE,
          sourceId: execution.id,
        });
      }
      if (kg && harvestDepositId && context.cropId) {
        const key = stockKeyOf({
          itemType: StockItemType.CROP,
          cropId: context.cropId,
          campaignId: context.campaignId,
          zafra: context.zafra,
          depositId: harvestDepositId,
        });
        await this.stock.moveWithin(tx, locked.accountId, userId, [{ key, direction: InOutDirection.IN, amount: kg.toNumber(), unitMeasurement: GRAIN_UNIT, ...origin }], {
          movementTypeId: movementType.id,
          operationDate: dto.date,
          detail: `Ingreso de cosecha del ${dto.date}`,
          sourceType: HARVEST_SOURCE,
          sourceId: execution.id,
        });
      }
      return this.activities.update(id, { status: ActivityStatus.EXECUTED }, tx);
      });
    });
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /**
   * The cycle a body asks for: `cycleId` as is (checked when locked) or `cycle` by its keys (found or
   * created). Both at once is a 400; none is `null` (an edit that keeps its cycle).
   */
  private async cycleIdOf(accountId: string, dto: UpdateActivityDto, tx: Tx): Promise<string | null> {
    if (dto.cycleId && dto.cycle) throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'Indicá el ciclo por su id o por sus claves, no los dos');
    if (dto.cycle) return this.cycles.findOrCreateWithin(tx, accountId, dto.cycle, day(dto.date));
    return dto.cycleId?.trim() || null;
  }

  /** The cycle locked (after the labor), of the account and with its campaign open. */
  private async openCycle(cycleId: string, accountId: string | undefined, tx: Tx): Promise<LockedActivityCycle> {
    const cycle = await this.activities.lockCycle(cycleId, accountId, tx);
    if (!cycle) throw invalidReference('El ciclo indicado');
    assertCampaignOpen({ name: cycle.campaignName, state: cycle.campaignState });
    return cycle;
  }

  /**
   * The withdrawal order follows the labor: a SCHEDULED labor reserves its supplies with a deposit
   * with one order; a PLANNED one, nothing. The stored order stays (with its number) while it asks
   * for the same; otherwise it is deleted (releasing the reservation) and, if there is something to
   * reserve, created again. An order with withdrawals cannot change (409 ACTIVITY_ORDER_STARTED).
   */
  private async syncReservation(accountId: string, activity: ActivityRow, orderId: string | null, tx: Tx): Promise<ActivityRow> {
    const items = activity.status === ActivityStatus.SCHEDULED ? orderItemsOf(activity.supplies) : [];
    const order = orderId ? await this.orders.lockedOrder(tx, accountId, orderId) : null;
    if (!order && !items.length) return activity;

    const context = await this.activities.orderContextOf(activity.cycleId, tx);
    const header: OrderHeader = { campaignId: context.campaignId, zafra: context.zafra || null, contractorId: activity.contractorId };
    if (order && items.length && sameOrder(order, header, items)) return activity;

    if (order) {
      assertOrderUntouched(order);
      await this.orders.removeWithin(tx, accountId, order.id);
    }
    if (!items.length) return this.activities.update(activity.id, { withdrawalOrderId: null }, tx);
    const created = await this.orders.createWithin(tx, accountId, {
      orderType: WithdrawalOrderType.AUTOMATIC,
      ...header,
      withdrawId: activity.contractorId,
      fieldName: context.lot.field.name,
      reason: ACTIVITY_ORDER_REASON,
      // The crop as the screens label it (getCropLabel reads the descriptions).
      cropData: context.crop ?? null,
      labor: LABOR_LABEL[activity.type],
      items,
    });
    return this.activities.update(activity.id, { withdrawalOrderId: created.id }, tx);
  }

  /** Third parties, inputs, deposits, labor services and vehicles of the account (those that come). */
  private async assertReferences(accountId: string, dto: UpdateActivityDto, tx: Tx): Promise<void> {
    const parties = ids([dto.contractorId, dto.engineerId, ...(dto.services ?? []).map((l) => l.contractorId)]);
    if (parties.length && (await this.activities.socialEntitiesOf(accountId, parties, tx)).length !== parties.length) {
      throw invalidReference('El tercero indicado');
    }
    const inputs = ids((dto.supplies ?? []).map((l) => l.inputId));
    if (inputs.length && (await this.activities.inputsOf(accountId, inputs, tx)).length !== inputs.length) {
      throw invalidReference('El insumo indicado');
    }
    const deposits = ids((dto.supplies ?? []).map((l) => l.depositId));
    if (deposits.length && (await this.activities.depositsOf(accountId, deposits, tx)).length !== deposits.length) {
      throw invalidReference('El depósito indicado');
    }
    const services = ids((dto.services ?? []).map((l) => l.laborServiceId));
    if (services.length && (await this.activities.laborServicesOf(accountId, services, tx)).length !== services.length) {
      throw invalidReference('El servicio de labor indicado');
    }
    const vehicles = ids((dto.vehicles ?? []).map((l) => l.vehicleId));
    if (vehicles.length && (await this.activities.vehiclesOf(accountId, vehicles, tx)).length !== vehicles.length) {
      throw invalidReference('El vehículo indicado');
    }
  }
}
