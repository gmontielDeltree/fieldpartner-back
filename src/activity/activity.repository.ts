import { Injectable } from '@nestjs/common';
import { ActivityStatus, ActivityType, CampaignState, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ACTIVITY_SELECT, ActivityRow } from './dto/activity.dto';
import { ActivityQueryDto } from './dto/activity-input.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** The labor's keys, read under lock before an edit or a delete. */
export interface LockedActivity {
  id: string;
  accountId: string;
  cycleId: string;
  status: ActivityStatus;
  type: ActivityType;
  hectares: Prisma.Decimal | null;
  withdrawalOrderId: string | null;
  workOrderNumber: number | null;
}

/** The cycle of a labor, locked, with its campaign. */
export interface LockedActivityCycle {
  id: string;
  accountId: string;
  campaignName: string;
  campaignState: CampaignState;
}

@Injectable()
export class ActivityRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<ActivityQueryDto, 'accountId'>): Promise<ActivityRow[]> {
    return this.prisma.activity.findMany({
      where: {
        accountId,
        ...(filter.cycleId && { cycleId: filter.cycleId }),
        ...(filter.status && { status: filter.status }),
        ...(filter.inPlan && { inPlan: filter.inPlan === 'true' }),
        ...((filter.campaignId || filter.lotId || filter.fieldId) && {
          cycle: {
            ...(filter.campaignId && { campaignId: filter.campaignId }),
            ...(filter.lotId && { lotId: filter.lotId }),
            ...(filter.fieldId && { lot: { fieldId: filter.fieldId } }),
          },
        }),
      },
      select: ACTIVITY_SELECT,
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<ActivityRow | null> {
    return db.activity.findFirst({ where: { id, ...(accountId && { accountId }) }, select: ACTIVITY_SELECT });
  }

  async lock(id: string, accountId: string | undefined, db: Db): Promise<LockedActivity | null> {
    const rows = await db.$queryRaw<LockedActivity[]>`
      SELECT id, "accountId", "cycleId", status, type, hectares, "withdrawalOrderId", "workOrderNumber"
      FROM activities
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  /**
   * The cycle under `FOR UPDATE` (two labors of the same cycle are written one at a time: the
   * single-harvest check), with its campaign. Always locked after the labor, never before.
   */
  async lockCycle(id: string, accountId: string | undefined, db: Db): Promise<LockedActivityCycle | null> {
    const rows = await db.$queryRaw<LockedActivityCycle[]>`
      SELECT cc.id, cc."accountId", c.name AS "campaignName", c.state AS "campaignState"
      FROM crop_cycles cc JOIN campaigns c ON c.id = cc."campaignId"
      WHERE cc.id = ${id} ${accountId ? Prisma.sql`AND cc."accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE OF cc`;
    return rows[0] ?? null;
  }

  othersOfCycle(cycleId: string, excludeId: string | null, db: Db) {
    return db.activity.findMany({
      where: { cycleId, ...(excludeId && { id: { not: excludeId } }) },
      select: { type: true },
    });
  }

  /** What the withdrawal order of a scheduled labor copies from its cycle. */
  orderContextOf(cycleId: string, db: Db) {
    return db.cropCycle.findUniqueOrThrow({
      where: { id: cycleId },
      select: { campaignId: true, zafra: true, crop: { select: { id: true, descriptionES: true, descriptionPT: true, descriptionEN: true } }, lot: { select: { field: { select: { name: true } } } } },
    });
  }

  /** What the execution of a labor needs from its cycle: the grain's campaign, zafra and crop, and the lot as origin. */
  executionContextOf(cycleId: string, db: Db) {
    return db.cropCycle.findUniqueOrThrow({
      where: { id: cycleId },
      select: { campaignId: true, zafra: true, cropId: true, lotId: true, lot: { select: { fieldId: true } } },
    });
  }

  orderNumberOf(id: string, db: Db): Promise<{ orderNumber: number } | null> {
    return db.withdrawalOrder.findUnique({ where: { id }, select: { orderNumber: true } });
  }

  /** Unit of each input (the stock movements carry it). */
  inputUnitsOf(ids: string[], db: Db) {
    return db.input.findMany({ where: { id: { in: ids } }, select: { id: true, unitMeasurement: true } });
  }

  movementTypeByName(name: string, db: Db) {
    return db.movementType.findFirst({ where: { name }, select: { id: true } });
  }

  // ── References (validated against the account) ────────────────────────────

  socialEntitiesOf(accountId: string, ids: string[], db: Db) {
    return db.socialEntity.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  inputsOf(accountId: string, ids: string[], db: Db) {
    return db.input.findMany({ where: { id: { in: ids }, OR: [{ accountId }, { accountId: null }] }, select: { id: true } });
  }

  depositsOf(accountId: string, ids: string[], db: Db) {
    return db.deposit.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  laborServicesOf(accountId: string, ids: string[], db: Db) {
    return db.laborService.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  vehiclesOf(accountId: string, ids: string[], db: Db) {
    return db.vehicle.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  // ── Writes ────────────────────────────────────────────────────────────────

  create(data: Prisma.ActivityUncheckedCreateInput, db: Db): Promise<ActivityRow> {
    return db.activity.create({ data, select: ACTIVITY_SELECT });
  }

  update(id: string, data: Prisma.ActivityUncheckedUpdateInput, db: Db): Promise<ActivityRow> {
    return db.activity.update({ where: { id }, data, select: ACTIVITY_SELECT });
  }

  createExecution(data: Prisma.ActivityExecutionUncheckedCreateInput, db: Db): Promise<{ id: string }> {
    return db.activityExecution.create({ data, select: { id: true } });
  }

  async deleteSowing(activityId: string, db: Db): Promise<void> {
    await db.activitySowingDetail.deleteMany({ where: { activityId } });
  }

  async remove(id: string, db: Db): Promise<void> {
    await db.activity.delete({ where: { id } });
  }
}
