import { Injectable } from '@nestjs/common';
import { CampaignState, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CAMPAIGN_EXPENSE_SELECT, CampaignExpenseRow } from './dto/campaign-expense.dto';
import { CampaignExpenseQueryDto } from './dto/campaign-expense-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** The expense's keys, read under lock before an edit or a delete. */
export interface LockedCampaignExpense {
  id: string;
  accountId: string;
  campaignId: string;
  zafra: string;
  fieldId: string;
  lotId: string;
}

@Injectable()
export class CampaignExpenseRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<CampaignExpenseQueryDto, 'accountId'>): Promise<CampaignExpenseRow[]> {
    return this.prisma.campaignExpense.findMany({
      where: {
        accountId,
        ...(filter.campaignId && { campaignId: filter.campaignId }),
        ...(filter.zafra !== undefined && { zafra: filter.zafra.trim() }),
        ...(filter.lotId && { lotId: filter.lotId }),
      },
      select: CAMPAIGN_EXPENSE_SELECT,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<CampaignExpenseRow | null> {
    return db.campaignExpense.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: CAMPAIGN_EXPENSE_SELECT,
    });
  }

  /** The expense under `FOR UPDATE`: two saves of the same lot go one after the other. */
  async lock(id: string, accountId: string | undefined, db: Db): Promise<LockedCampaignExpense | null> {
    const rows = await db.$queryRaw<LockedCampaignExpense[]>`
      SELECT id, "accountId", "campaignId", zafra, "fieldId", "lotId"
      FROM campaign_expenses
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  create(data: Prisma.CampaignExpenseUncheckedCreateInput, db: Db): Promise<CampaignExpenseRow> {
    return db.campaignExpense.create({ data, select: CAMPAIGN_EXPENSE_SELECT });
  }

  update(id: string, data: Prisma.CampaignExpenseUncheckedUpdateInput, db: Db): Promise<CampaignExpenseRow> {
    return db.campaignExpense.update({ where: { id }, data, select: CAMPAIGN_EXPENSE_SELECT });
  }

  async deleteHarvest(expenseId: string, db: Db): Promise<void> {
    await db.campaignExpenseHarvest.deleteMany({ where: { expenseId } });
  }

  /** Lines go with it (cascade). */
  async remove(id: string, db: Db): Promise<void> {
    await db.campaignExpense.delete({ where: { id } });
  }

  // ── References (validated against the account) ────────────────────────────

  campaignOf(accountId: string, id: string, db: Db): Promise<{ id: string; name: string; state: CampaignState; zafras: string[] } | null> {
    return db.campaign.findFirst({ where: { id, accountId }, select: { id: true, name: true, state: true, zafras: true } });
  }

  async fieldExists(accountId: string, id: string, db: Db): Promise<boolean> {
    return (await db.field.count({ where: { id, accountId } })) > 0;
  }

  /** The lot, if it is of that field. */
  async lotOfField(fieldId: string, lotId: string, db: Db): Promise<boolean> {
    return (await db.lot.count({ where: { id: lotId, fieldId } })) > 0;
  }

  async cropExists(id: string, db: Db): Promise<boolean> {
    return (await db.crop.count({ where: { id } })) > 0;
  }
}
