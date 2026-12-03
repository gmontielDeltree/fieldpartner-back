import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { LotRecordRepository } from '../../common/lot-record/lot-record.repository';
import { assertCampaignOpen, assertLotAndCampaign } from '../../common/lot-record/lot-record.rules';
import { SoilAnalysisRepository } from '../soil-analysis.repository';
import { CreateSoilAnalysisDto, UpdateSoilAnalysisDto } from '../dto/soil-analysis-input.dto';
import { SoilAnalysisRow } from '../dto/soil-analysis.dto';
import { assertUniqueVariables, headerOf } from './soil-analysis.rules';

type Tx = Prisma.TransactionClient;

const WHAT = 'sus análisis de suelo';
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

const valueRows = (values: CreateSoilAnalysisDto['values'] = []) => values.map((v) => ({ variable: v.variable, value: v.value }));
const fileRows = (files: CreateSoilAnalysisDto['files'] = []) =>
  files.map((f, position) => ({ position, fileName: f.fileName.trim(), originalName: f.originalName?.trim() || null }));

/**
 * Soil analyses of a lot (KAN-76 phase 4). Each write is one transaction: the analysis locked
 * (`FOR UPDATE`), lot, campaign and laboratory of the account, the campaign open (also the one it had),
 * values and files replaced whole when they come.
 */
@Injectable()
export class SoilAnalysisBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analyses: SoilAnalysisRepository,
    private readonly refs: LotRecordRepository,
  ) {}

  create(accountId: string, userId: string | null, dto: CreateSoilAnalysisDto): Promise<SoilAnalysisRow> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertReferences(accountId, dto, tx);
      assertUniqueVariables(dto.values ?? []);
      return this.analyses.create(
        {
          ...headerOf(dto),
          accountId,
          lotId: dto.lotId,
          campaignId: dto.campaignId || null,
          date: day(dto.date),
          userId,
          values: { create: valueRows(dto.values) },
          files: { create: fileRows(dto.files) },
        } as Prisma.SoilAnalysisUncheckedCreateInput,
        tx,
      );
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's analysis is a 404. */
  update(id: string, accountId: string | undefined, dto: UpdateSoilAnalysisDto): Promise<SoilAnalysisRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.analyses.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Soil analysis ${id} not found`);
      if (before.campaignId) assertCampaignOpen(await this.refs.campaignById(before.campaignId, tx), WHAT);
      await this.assertReferences(before.accountId, dto, tx);
      if (dto.values) assertUniqueVariables(dto.values);
      return this.analyses.update(
        id,
        {
          ...headerOf(dto),
          ...(dto.lotId !== undefined && { lotId: dto.lotId }),
          ...(dto.campaignId !== undefined && { campaignId: dto.campaignId || null }),
          ...(dto.date !== undefined && { date: day(dto.date) }),
          ...(dto.values && { values: { deleteMany: {}, create: valueRows(dto.values) } }),
          ...(dto.files && { files: { deleteMany: {}, create: fileRows(dto.files) } }),
        },
        tx,
      );
    });
  }

  /** Deletes the analysis with its values and files (the files stay in the images API). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.analyses.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Soil analysis ${id} not found`);
      if (before.campaignId) assertCampaignOpen(await this.refs.campaignById(before.campaignId, tx), WHAT);
      await this.analyses.delete(id, tx);
    });
  }

  /** Lot and campaign (open) of the account, and the laboratory a third party of the account. */
  private async assertReferences(accountId: string, dto: UpdateSoilAnalysisDto, tx: Tx): Promise<void> {
    await assertLotAndCampaign(this.refs, tx, accountId, dto, WHAT);
    const laboratoryId = dto.laboratoryId?.trim();
    if (laboratoryId && !(await this.refs.socialEntityOf(accountId, laboratoryId, tx))) {
      throw new BusinessException(BusinessErrorCode.INVALID_REFERENCE, 'El laboratorio indicado no existe en la cuenta', HttpStatus.BAD_REQUEST);
    }
  }
}
