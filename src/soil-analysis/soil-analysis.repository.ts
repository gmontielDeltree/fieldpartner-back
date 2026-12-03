import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SoilAnalysisQueryDto } from './dto/soil-analysis-input.dto';
import { SOIL_ANALYSIS_SELECT, SoilAnalysisRow } from './dto/soil-analysis.dto';

type Db = Prisma.TransactionClient | PrismaService;

/** Soil analyses of the lots (KAN-76 phase 4). */
@Injectable()
export class SoilAnalysisRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(accountId: string, filter: Omit<SoilAnalysisQueryDto, 'accountId'>): Promise<SoilAnalysisRow[]> {
    return this.prisma.soilAnalysis.findMany({
      where: {
        accountId,
        ...(filter.lotId && { lotId: filter.lotId }),
        ...(filter.fieldId && { lot: { fieldId: filter.fieldId } }),
        ...(filter.campaignId && { campaignId: filter.campaignId }),
      },
      select: SOIL_ANALYSIS_SELECT,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** `accountId` undefined = no account filter (GENERAL_ADMIN). */
  findOne(id: string, accountId?: string, db: Db = this.prisma): Promise<SoilAnalysisRow | null> {
    return db.soilAnalysis.findFirst({ where: { id, ...(accountId && { accountId }) }, select: SOIL_ANALYSIS_SELECT });
  }

  /** The analysis under `FOR UPDATE`. */
  async lock(id: string, accountId: string | undefined, db: Db): Promise<{ id: string; accountId: string; campaignId: string | null } | null> {
    const rows = await db.$queryRaw<{ id: string; accountId: string; campaignId: string | null }[]>`
      SELECT id, "accountId", "campaignId" FROM soil_analyses
      WHERE id = ${id} ${accountId ? Prisma.sql`AND "accountId" = ${accountId}` : Prisma.empty}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  create(data: Prisma.SoilAnalysisUncheckedCreateInput, db: Db): Promise<SoilAnalysisRow> {
    return db.soilAnalysis.create({ data, select: SOIL_ANALYSIS_SELECT });
  }

  update(id: string, data: Prisma.SoilAnalysisUncheckedUpdateInput, db: Db): Promise<SoilAnalysisRow> {
    return db.soilAnalysis.update({ where: { id }, data, select: SOIL_ANALYSIS_SELECT });
  }

  async delete(id: string, db: Db): Promise<void> {
    await db.soilAnalysis.delete({ where: { id } });
  }
}
