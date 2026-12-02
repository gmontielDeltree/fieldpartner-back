import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ActivityType, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { ActivityRepository } from '../activity.repository';
import { CreateActivityDto, UpdateActivityDto } from '../dto/activity-input.dto';
import { ActivityRow } from '../dto/activity.dto';
import { assertCampaignOpen, assertNotExecuted, assertSingleHarvest } from './activity.rules';
import { createData, headerOf, serviceRow, sowingRow, supplyRow, totalOf, vehicleRow } from './activity-data';

type Tx = Prisma.TransactionClient;

const invalidReference = (label: string, details?: unknown) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST, details);

const ids = (values: (string | null | undefined)[]) => [...new Set(values.map((v) => (v ?? '').trim()).filter(Boolean))];

/**
 * Labors of a crop cycle (KAN-76). One row from the plan to the execution. Each write is one
 * transaction: the labor locked (`FOR UPDATE`), then its cycle (single harvest per cycle), the
 * lines replaced whole when they come and the total recomputed. A closed campaign is read-only;
 * an EXECUTED labor too.
 */
@Injectable()
export class ActivityBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivityRepository,
  ) {}

  async create(accountId: string, dto: CreateActivityDto): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const cycle = await this.activities.lockCycle(dto.cycleId, accountId, tx);
      if (!cycle) throw invalidReference('El ciclo indicado');
      assertCampaignOpen({ name: cycle.campaignName, state: cycle.campaignState });
      assertSingleHarvest(dto.type, await this.activities.othersOfCycle(cycle.id, null, tx));
      await this.assertReferences(accountId, dto, tx);
      return this.activities.create(createData(accountId, cycle.id, dto), tx);
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's labor is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateActivityDto): Promise<ActivityRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.activities.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Activity ${id} not found`);
      assertNotExecuted(before);
      const cycle = await this.activities.lockCycle(before.cycleId, undefined, tx);
      if (cycle) assertCampaignOpen({ name: cycle.campaignName, state: cycle.campaignState });
      const type = dto.type ?? before.type;
      if (type !== before.type) assertSingleHarvest(type, await this.activities.othersOfCycle(before.cycleId, id, tx));
      await this.assertReferences(before.accountId, dto, tx);

      const hectares = dto.hectares !== undefined ? dto.hectares : before.hectares;
      if (dto.sowing !== undefined || type !== ActivityType.SOWING) await this.activities.deleteSowing(id, tx);
      const updated = await this.activities.update(
        id,
        {
          ...headerOf(dto),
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
      return totalCost.equals(updated.totalCost) ? updated : this.activities.update(id, { totalCost }, tx);
    });
  }

  /** A PLANNED or SCHEDULED labor (with its lines). An EXECUTED one stays (409). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.activities.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Activity ${id} not found`);
      assertNotExecuted(before);
      const cycle = await this.activities.lockCycle(before.cycleId, undefined, tx);
      if (cycle) assertCampaignOpen({ name: cycle.campaignName, state: cycle.campaignState });
      await this.activities.remove(id, tx);
    });
  }

  // ── internals ─────────────────────────────────────────────────────────────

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
