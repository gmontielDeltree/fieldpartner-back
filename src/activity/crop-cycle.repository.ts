import { Injectable } from '@nestjs/common';
import { CampaignState, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CROP_CYCLE_SELECT, CropCycleRow } from './dto/crop-cycle.dto';
import { CropCycleQueryDto } from './dto/crop-cycle-input.dto';
import { ACTIVITY_SELECT } from './dto/activity.dto';

type Db = Prisma.TransactionClient | PrismaService;

export interface CampaignInfo {
  id: string;
  name: string;
  state: CampaignState;
  zafras: string[];
  lotLayoutId: string;
}

export interface LotInfo {
  id: string;
  fieldId: string;
  layoutId: string;
  archivedAt: Date | null;
  hectares: number | null;
  declaredHectares: number | null;
}

/** The cycle's keys, read under lock before an edit or a delete. */
export interface LockedCycle {
  id: string;
  accountId: string;
  campaignId: string;
  lotId: string;
  zafra: string;
  cropId: string | null;
  startDate: Date | null;
  endDate: Date | null;
}

/** A cycle with its full labors (to copy a plan). */
export const CYCLE_TO_COPY_SELECT = {
  id: true,
  zafra: true,
  lotId: true,
  cropId: true,
  startDate: true,
  endDate: true,
  /** Only the plan is copied (not the labors added in the lot agenda). */
  activities: { where: { inPlan: true }, select: ACTIVITY_SELECT },
} as const satisfies Prisma.CropCycleSelect;

export type CycleToCopy = Prisma.CropCycleGetPayload<{ select: typeof CYCLE_TO_COPY_SELECT }>;

@Injectable()
export class CropCycleRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<CropCycleQueryDto, 'accountId'>): Promise<CropCycleRow[]> {
    return this.prisma.cropCycle.findMany({
      where: {
        accountId,
        ...(filter.campaignId && { campaignId: filter.campaignId }),
        ...(filter.lotId && { lotId: filter.lotId }),
        ...(filter.fieldId && { lot: { fieldId: filter.fieldId } }),
      },
      select: CROP_CYCLE_SELECT,
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<CropCycleRow | null> {
    return db.cropCycle.findFirst({ where: { id, ...(accountId && { accountId }) }, select: CROP_CYCLE_SELECT });
  }

  async lock(id: string, accountId: string | undefined, db: Db): Promise<LockedCycle | null> {
    const rows = await db.$queryRaw<LockedCycle[]>`
      SELECT id, "accountId", "campaignId", "lotId", zafra, "cropId", "startDate", "endDate"
      FROM crop_cycles
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  /**
   * Locks the labors of a cycle (before the cycle: the labor writes lock labor → cycle, and a
   * cycle delete has to follow the same order).
   */
  async lockActivitiesOf(cycleId: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM activities WHERE "cycleId" = ${cycleId} ORDER BY id FOR UPDATE`;
  }

  /** Locks the lot: the cycles of a lot are created and moved one at a time (overlap check). */
  async lockLot(lotId: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM lots WHERE id = ${lotId} FOR UPDATE`;
  }

  campaignOf(accountId: string, id: string, db: Db): Promise<CampaignInfo | null> {
    return db.campaign.findFirst({
      where: { id, accountId },
      select: { id: true, name: true, state: true, zafras: true, lotLayoutId: true },
    });
  }

  lotOf(id: string, db: Db): Promise<LotInfo | null> {
    return db.lot.findUnique({
      where: { id },
      select: { id: true, fieldId: true, layoutId: true, archivedAt: true, hectares: true, declaredHectares: true },
    });
  }

  lotsOf(ids: string[], db: Db): Promise<LotInfo[]> {
    return db.lot.findMany({
      where: { id: { in: ids } },
      select: { id: true, fieldId: true, layoutId: true, archivedAt: true, hectares: true, declaredHectares: true },
    });
  }

  async cropExists(id: string, db: Db): Promise<boolean> {
    return (await db.crop.count({ where: { id } })) > 0;
  }

  /** The other cycles of the lot in the campaign (for the overlap check). */
  cyclesOfLot(campaignId: string, lotId: string, excludeId: string | null, db: Db) {
    return db.cropCycle.findMany({
      where: { campaignId, lotId, ...(excludeId && { id: { not: excludeId } }) },
      select: { id: true, startDate: true, endDate: true },
    });
  }

  /** The cycles of a lot in a campaign with this zafra and crop (oldest first). */
  cyclesByKey(accountId: string, key: { campaignId: string; lotId: string; zafra: string; cropId: string | null }, db: Db) {
    return db.cropCycle.findMany({
      where: { accountId, campaignId: key.campaignId, lotId: key.lotId, zafra: key.zafra, cropId: key.cropId },
      select: { id: true, startDate: true, endDate: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  activitiesOf(cycleId: string, db: Db) {
    return db.activity.findMany({ where: { cycleId }, select: { id: true, status: true, type: true } });
  }

  /** Locks the campaign: two copies of a plan to it go one after the other. */
  async lockCampaign(id: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`;
  }

  async campaignHasCycles(campaignId: string, db: Db): Promise<boolean> {
    return (await db.cropCycle.count({ where: { campaignId } })) > 0;
  }

  cyclesToCopy(where: Prisma.CropCycleWhereInput, db: Db): Promise<CycleToCopy[]> {
    return db.cropCycle.findMany({ where, select: CYCLE_TO_COPY_SELECT, orderBy: { startDate: 'asc' } });
  }

  inputsOf(accountId: string, ids: string[], db: Db) {
    return db.input.findMany({ where: { id: { in: ids }, OR: [{ accountId }, { accountId: null }] }, select: { id: true } });
  }

  laborServicesOf(accountId: string, ids: string[], db: Db) {
    return db.laborService.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  // ── Writes ────────────────────────────────────────────────────────────────

  create(data: Prisma.CropCycleUncheckedCreateInput, db: Db): Promise<CropCycleRow> {
    return db.cropCycle.create({ data, select: CROP_CYCLE_SELECT });
  }

  update(id: string, data: Prisma.CropCycleUncheckedUpdateInput, db: Db): Promise<CropCycleRow> {
    return db.cropCycle.update({ where: { id }, data, select: CROP_CYCLE_SELECT });
  }

  /** Its PLANNED labors go first (lines in cascade). */
  async remove(id: string, db: Db): Promise<void> {
    await db.activity.deleteMany({ where: { cycleId: id } });
    await db.cropCycle.delete({ where: { id } });
  }
}
