import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ActivityStatus, ActivityType, Prisma, WithdrawalOrderType } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { WithdrawalOrderBusiness } from '../../withdrawal-order/businessLogic/withdrawal-order.business';
import { ActivityRepository, LockedActivityCycle } from '../activity.repository';
import { CreateActivityDto, UpdateActivityDto } from '../dto/activity-input.dto';
import { ActivityRow } from '../dto/activity.dto';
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
import { createData, day, headerOf, serviceRow, sowingRow, supplyRow, totalOf, vehicleRow } from './activity-data';
import { CropCycleBusiness } from './crop-cycle.business';

type Tx = Prisma.TransactionClient;

const badRequest = (code: BusinessErrorCode, message: string) => new BusinessException(code, message, HttpStatus.BAD_REQUEST);
const invalidReference = (label: string, details?: unknown) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST, details);

const ids = (values: (string | null | undefined)[]) => [...new Set(values.map((v) => (v ?? '').trim()).filter(Boolean))];

/** Reason of the withdrawal order of a scheduled labor (as the legacy agenda wrote it). */
export const ACTIVITY_ORDER_REASON = 'Reserva de stock';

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
  ) {}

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
