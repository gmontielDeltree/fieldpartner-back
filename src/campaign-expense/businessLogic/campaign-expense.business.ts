import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CampaignExpenseRepository } from '../campaign-expense.repository';
import {
  CampaignExpenseAdditionalDto,
  CampaignExpenseHarvestDto,
  CampaignExpenseInputDto,
  CampaignExpenseMachineryDto,
  CampaignExpenseServiceDto,
  CreateCampaignExpenseDto,
} from '../dto/create-campaign-expense.dto';
import { UpdateCampaignExpenseDto } from '../dto/update-campaign-expense.dto';
import { CampaignExpenseRow } from '../dto/campaign-expense.dto';
import {
  assertCampaignOpen,
  conceptTotal,
  expenseZafra,
  harvestTotal,
  inputTotal,
  machineryTotal,
  serviceTotal,
} from './campaign-expense.rules';

type Tx = Prisma.TransactionClient;

const ref = (value?: string | null) => (value ?? '').trim() || null;
const day = (value?: string | null) => (value ? new Date(`${value}T00:00:00.000Z`) : null);

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

/** Text columns of a line: trimmed, empty → null. */
const texts = <T extends object>(line: T, keys: (keyof T)[]) =>
  Object.fromEntries(keys.filter((k) => line[k] !== undefined).map((k) => [k, ref(line[k] as string | null)]));

/** Number columns of a line as they come (null stays null). */
const numbers = <T extends object>(line: T, keys: (keyof T)[]) =>
  Object.fromEntries(keys.filter((k) => line[k] !== undefined).map((k) => [k, line[k] ?? null]));

const PARTY = ['companyRef', 'companyName', 'contractRef', 'contractName'] as const;

const inputRow = (l: CampaignExpenseInputDto, position: number) => ({
  position,
  ...texts(l, ['activityRef', 'sourceLineRef', 'laborRef', 'laborName', 'inputRef', 'inputName', 'unit', ...PARTY]),
  ...numbers(l, ['quantityPerHa', 'hectares', 'unitValue']),
  totalValue: inputTotal(l),
});

const harvestRow = (l: CampaignExpenseHarvestDto) => ({
  ...texts(l, ['activityRef', 'laborRef', 'cropRef', 'cropName', 'yieldUnit', ...PARTY]),
  ...numbers(l, ['yieldQuantity', 'unitValue']),
  totalValue: harvestTotal(l),
});

const serviceRow = (l: CampaignExpenseServiceDto, position: number) => ({
  position,
  ...texts(l, ['activityRef', 'sourceLineRef', 'laborRef', 'laborName', 'service', 'contractor', 'unit']),
  ...numbers(l, ['units', 'hectares', 'unitValue']),
  date: day(l.date),
  totalValue: serviceTotal(l),
});

const machineryRow = (m: CampaignExpenseMachineryDto, position: number) => ({
  position,
  ...texts(m, ['activityRef', 'sourceLineRef', 'laborRef', 'laborName', 'vehicleRef', 'vehicleName']),
  ...numbers(m, ['hours']),
  date: day(m.date),
  totalValue: machineryTotal(m),
  concepts: {
    create: (m.concepts ?? []).map((c, i) => ({
      position: i,
      ...texts(c, ['conceptRef', 'conceptCode', 'conceptName', 'costCenter', 'unit']),
      ...numbers(c, ['quantity', 'unitValue']),
      totalValue: conceptTotal(c),
    })),
  },
});

const additionalRow = (l: CampaignExpenseAdditionalDto, position: number) => ({
  position,
  ...texts(l, ['laborRef', 'laborName', 'expenseTypeRef', 'expenseTypeName', 'description', 'reference', ...PARTY]),
  date: day(l.date) as Date,
  amount: l.amount,
});

/** Header columns that come (keys and lines apart). */
const headerOf = (dto: UpdateCampaignExpenseDto): Prisma.CampaignExpenseUncheckedUpdateInput => ({
  ...texts(dto, ['cropName', 'alternativeCurrency']),
  ...numbers(dto, ['hectares', 'alternativeCurrencyRate']),
  ...(dto.cropId !== undefined && { cropId: ref(dto.cropId) }),
});

/**
 * Campaign expenses (KAN-73). One per account + campaign + zafra + lot (P2002 → 409). Each write is
 * one transaction over the expense and its line tables; the line arrays that come replace the
 * stored ones whole and their totals are computed here. A CLOSED campaign makes its expenses
 * read-only: create, edit (also moving an expense to or from it) and delete give 409.
 */
@Injectable()
export class CampaignExpenseBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expenses: CampaignExpenseRepository,
  ) {}

  async create(accountId: string, dto: CreateCampaignExpenseDto): Promise<CampaignExpenseRow> {
    return this.prisma.$transaction(async (tx) => {
      const campaign = await this.expenses.campaignOf(accountId, dto.campaignId, tx);
      if (!campaign) throw invalidReference('La campaña indicada');
      assertCampaignOpen(campaign);
      const zafra = expenseZafra(campaign.zafras, dto.zafra);
      await this.assertPlace(accountId, dto.fieldId, dto.lotId, tx);
      await this.assertCrop(dto.cropId, tx);

      return this.expenses.create(
        {
          ...(headerOf(dto) as Prisma.CampaignExpenseUncheckedCreateInput),
          accountId,
          campaignId: campaign.id,
          zafra,
          fieldId: dto.fieldId,
          lotId: dto.lotId,
          inputs: { create: (dto.inputs ?? []).map(inputRow) },
          services: { create: (dto.services ?? []).map(serviceRow) },
          machineries: { create: (dto.machineries ?? []).map(machineryRow) },
          additionals: { create: (dto.additionals ?? []).map(additionalRow) },
          ...(dto.harvest && { harvest: { create: harvestRow(dto.harvest) } }),
        },
        tx,
      );
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's expense is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateCampaignExpenseDto): Promise<CampaignExpenseRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.expenses.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Campaign expense ${id} not found`);
      const owner = before.accountId;

      const current = await this.expenses.campaignOf(owner, before.campaignId, tx);
      if (current) assertCampaignOpen(current);
      const campaign = dto.campaignId && dto.campaignId !== before.campaignId
        ? await this.expenses.campaignOf(owner, dto.campaignId, tx)
        : current;
      if (!campaign) throw invalidReference('La campaña indicada');
      assertCampaignOpen(campaign);
      // Without a zafra in the body: the same campaign keeps its zafra, another one goes without.
      const zafra = expenseZafra(
        campaign.zafras,
        dto.zafra !== undefined ? dto.zafra : campaign.id === before.campaignId ? before.zafra : '',
      );
      const fieldId = dto.fieldId ?? before.fieldId;
      const lotId = dto.lotId ?? before.lotId;
      if (dto.fieldId !== undefined || dto.lotId !== undefined) await this.assertPlace(owner, fieldId, lotId, tx);
      if (dto.cropId !== undefined) await this.assertCrop(dto.cropId, tx);

      if (dto.harvest !== undefined) await this.expenses.deleteHarvest(id, tx);
      return this.expenses.update(
        id,
        {
          ...headerOf(dto),
          campaignId: campaign.id,
          zafra,
          fieldId,
          lotId,
          ...(dto.inputs && { inputs: { deleteMany: {}, create: dto.inputs.map(inputRow) } }),
          ...(dto.services && { services: { deleteMany: {}, create: dto.services.map(serviceRow) } }),
          ...(dto.machineries && { machineries: { deleteMany: {}, create: dto.machineries.map(machineryRow) } }),
          ...(dto.additionals && { additionals: { deleteMany: {}, create: dto.additionals.map(additionalRow) } }),
          ...(dto.harvest && { harvest: { create: harvestRow(dto.harvest) } }),
        },
        tx,
      );
    });
  }

  /** With its lines. A closed campaign keeps its expenses (409). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.expenses.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Campaign expense ${id} not found`);
      const campaign = await this.expenses.campaignOf(before.accountId, before.campaignId, tx);
      if (campaign) assertCampaignOpen(campaign);
      await this.expenses.remove(id, tx);
    });
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /** A field of the account and a lot of that field. */
  private async assertPlace(accountId: string, fieldId: string, lotId: string, tx: Tx): Promise<void> {
    if (!(await this.expenses.fieldExists(accountId, fieldId, tx))) throw invalidReference('El campo indicado');
    if (!(await this.expenses.lotOfField(fieldId, lotId, tx))) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        'El lote indicado no es del campo',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async assertCrop(cropId: string | null | undefined, tx: Tx): Promise<void> {
    const id = ref(cropId);
    if (id && !(await this.expenses.cropExists(id, tx))) {
      throw new BusinessException(BusinessErrorCode.INVALID_REFERENCE, 'El cultivo indicado no existe', HttpStatus.BAD_REQUEST);
    }
  }
}
