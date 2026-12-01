import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EXIT_FIELD_SELECT, ExitFieldRow } from './dto/exit-field.dto';
import { ExitFieldQueryDto } from './dto/exit-field-query.dto';

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class ExitFieldRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ─────────────────────────────────────────────────────────────────

  findAll(accountId: string, filter: Omit<ExitFieldQueryDto, 'accountId'>): Promise<ExitFieldRow[]> {
    return this.prisma.exitField.findMany({
      where: {
        accountId,
        ...(filter.campaignId && { campaignId: filter.campaignId }),
        ...(filter.cropId && { cropId: filter.cropId }),
        ...(filter.zafra !== undefined && { zafra: filter.zafra.trim() }),
      },
      select: EXIT_FIELD_SELECT,
      orderBy: [{ creationDate: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string): Promise<ExitFieldRow | null> {
    return this.prisma.exitField.findFirst({
      where: { id, ...(accountId && { accountId }) },
      select: EXIT_FIELD_SELECT,
    });
  }

  // ── Writes (inside the business transaction) ──────────────────────────────

  create(data: Prisma.ExitFieldUncheckedCreateInput, db: Db): Promise<ExitFieldRow> {
    return db.exitField.create({ data, select: EXIT_FIELD_SELECT });
  }

  // ── References (validated against the account) ────────────────────────────

  campaignOf(accountId: string, id: string, db: Db) {
    return db.campaign.findFirst({ where: { id, accountId }, select: { id: true, zafras: true } });
  }

  vehiclesOf(accountId: string, ids: string[], db: Db) {
    return db.vehicle.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }

  socialEntitiesOf(accountId: string, ids: string[], db: Db) {
    return db.socialEntity.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  }
}
