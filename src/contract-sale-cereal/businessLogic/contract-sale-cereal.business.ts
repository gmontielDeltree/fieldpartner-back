import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { IdempotencyRequest, runIdempotent } from '../../common/idempotency/idempotency';
import { NumeratorType, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { NumeratorRepository } from '../../numerator/numerator.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { StockBusiness } from '../../stock/businessLogic/stock.business';
import { ContractSaleCerealRepository } from '../contract-sale-cereal.repository';
import { CreateContractSaleCerealDto } from '../dto/create-contract-sale-cereal.dto';
import { UpdateContractSaleCerealDto } from '../dto/update-contract-sale-cereal.dto';
import { ContractSaleCerealRow } from '../dto/contract-sale-cereal.dto';
import {
  assertDeliveriesWithin,
  assertNotMovedWithDeliveries,
  activationChanges,
  commitChanges,
  contractAmounts,
  contractZafra,
  planDeliveryDates,
} from './contract-sale-cereal.rules';

type Tx = Prisma.TransactionClient;

const text = (value?: string | null) => (value ?? '').trim();
const ref = (value?: string | null) => text(value) || null;
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

/** The third parties of a contract (each one optional). */
const PARTY_KEYS = ['producerId', 'buyerId', 'delivererId', 'brokerId', 'commissionAgentId'] as const;

/** Plain columns of the DTO that go as they come (strings trimmed to null). */
const columnsOf = (dto: UpdateContractSaleCerealDto): Prisma.ContractSaleCerealUncheckedUpdateInput => {
  const data: Prisma.ContractSaleCerealUncheckedUpdateInput = {};
  if (dto.contractDate !== undefined) data.contractDate = day(dto.contractDate);
  if (dto.companyId !== undefined) data.companyId = dto.companyId;
  if (dto.cropId !== undefined) data.cropId = dto.cropId;
  for (const key of [...PARTY_KEYS, 'destinationId', 'condition', 'paymentMethod', 'contractType'] as const) {
    if (dto[key] !== undefined) data[key] = ref(dto[key]);
  }
  for (const key of [
    'brokerPercentage',
    'brokerAmountValue',
    'commissionAgentPercentage',
    'commissionAgentAmountValue',
    'kms',
    'quintalQuote',
    'valueQuote',
    'usdQuote',
    'valueCollected',
  ] as const) {
    if (dto[key] !== undefined) data[key] = dto[key];
  }
  if (dto.kg !== undefined) data.kg = dto.kg;
  if (dto.isOpenContract !== undefined) data.isOpenContract = dto.isOpenContract;
  if (dto.isActive !== undefined) data.isActive = dto.isActive;
  if (dto.currency !== undefined) data.currency = dto.currency;
  return data;
};

/**
 * Cereal sale contracts (KAN-73). Each write is one transaction: the contract, its delivery
 * dates and its committed kg in `crop_balances` (through `StockBusiness.commitCropWithin`).
 * Creating it also takes the CEREAL_SALE_CONTRACT number, which goes back with a rollback.
 * Editing locks the contract and applies only the kg difference, moving it between balances
 * when campaign, zafra or crop change.
 */
@Injectable()
export class ContractSaleCerealBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contracts: ContractSaleCerealRepository,
    private readonly numerators: NumeratorRepository,
    private readonly stock: StockBusiness,
  ) {}

  async create(accountId: string, dto: CreateContractSaleCerealDto, idem?: IdempotencyRequest): Promise<ContractSaleCerealRow> {
    const dates = dto.deliveryDates ?? [];
    if (dates.some((d) => d.id)) {
      throw new BusinessException(
        BusinessErrorCode.VALIDATION_ERROR,
        'Un contrato nuevo no tiene fechas de entrega guardadas',
        HttpStatus.BAD_REQUEST,
      );
    }
    assertDeliveriesWithin(dto.kg, dates.map((d) => d.kg));

    return this.prisma.$transaction((tx) => runIdempotent(tx, accountId, idem, async () => {
      const campaign = await this.contracts.campaignOf(accountId, dto.campaignId, tx);
      if (!campaign) throw invalidReference('La campaña indicada');
      const zafra = contractZafra(campaign.zafras, dto.zafra);
      await this.assertReferences(accountId, dto, tx);
      const account = await this.contracts.accountCurrency(accountId, tx);
      if (!account) throw new NotFoundException(`Account ${accountId} not found`);

      const contractNumber = await this.numerators.takeNext(accountId, NumeratorType.CEREAL_SALE_CONTRACT, tx);
      const created = await this.contracts.create(
        {
          ...(columnsOf(dto) as Prisma.ContractSaleCerealUncheckedCreateInput),
          accountId,
          contractNumber,
          contractDate: day(dto.contractDate),
          campaignId: campaign.id,
          zafra,
          companyId: dto.companyId,
          cropId: dto.cropId,
          kg: dto.kg,
          currency: dto.currency ?? account.currency,
          ...contractAmounts(dto),
          deliveryDates: { create: dates.map((d) => ({ deliveryDate: day(d.deliveryDate), kg: d.kg })) },
        },
        tx,
      );
      // A contract born withdrawn (isActive false) commits nothing.
      if (dto.isActive !== false) {
        await this.stock.commitCropWithin(
          tx,
          accountId,
          commitChanges(null, { campaignId: campaign.id, zafra, cropId: dto.cropId, kg: dto.kg }),
        );
      }
      return created;
    }));
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's contract is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateContractSaleCerealDto): Promise<ContractSaleCerealRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.contracts.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Sale contract ${id} not found`);
      const owner = before.accountId;

      const campaignId = dto.campaignId ?? before.campaignId;
      const campaign = await this.contracts.campaignOf(owner, campaignId, tx);
      if (!campaign) throw invalidReference('La campaña indicada');
      // Without a zafra in the body: the same campaign keeps its zafra, another one goes without.
      const zafra = contractZafra(
        campaign.zafras,
        dto.zafra !== undefined ? dto.zafra : campaign.id === before.campaignId ? before.zafra : '',
      );
      await this.assertReferences(owner, dto, tx);

      const moves = campaign.id !== before.campaignId || zafra !== before.zafra || (dto.cropId ?? before.cropId) !== before.cropId;
      const activating = dto.isActive !== undefined && dto.isActive !== before.isActive;
      const delivered = moves || activating ? ((await this.contracts.deliveredKgOf([id], tx)).get(id) ?? 0) : 0;
      assertNotMovedWithDeliveries(
        before,
        { campaignId: campaign.id, zafra, cropId: dto.cropId ?? before.cropId },
        delivered,
      );

      const kg = new Prisma.Decimal(dto.kg ?? before.kg);
      const existing = await this.contracts.deliveryDatesOf(id, tx);
      const plan = dto.deliveryDates ? planDeliveryDates(existing.map((d) => d.id), dto.deliveryDates) : null;
      const deliveryKgs = plan ? [...plan.create, ...plan.update].map((d) => d.kg) : existing.map((d) => d.kg);
      assertDeliveriesWithin(kg, deliveryKgs);

      // The amounts follow kg and quotes: recomputed when any of them comes.
      const amounts =
        dto.kg !== undefined || dto.quintalQuote !== undefined || dto.usdQuote !== undefined
          ? contractAmounts({
              kg,
              quintalQuote: dto.quintalQuote !== undefined ? dto.quintalQuote : before.quintalQuote,
              usdQuote: dto.usdQuote !== undefined ? dto.usdQuote : before.usdQuote,
            })
          : {};

      const updated = await this.contracts.update(
        id,
        {
          ...columnsOf(dto),
          campaignId: campaign.id,
          zafra,
          ...amounts,
          ...(plan && {
            deliveryDates: {
              ...(plan.deleteIds.length && { deleteMany: { id: { in: plan.deleteIds } } }),
              update: plan.update.map((d) => ({
                where: { id: d.id },
                data: { deliveryDate: day(d.deliveryDate), kg: d.kg },
              })),
              create: plan.create.map((d) => ({ deliveryDate: day(d.deliveryDate), kg: d.kg })),
            },
          }),
        },
        tx,
      );

      const changes = activationChanges(
        { campaignId: before.campaignId, zafra: before.zafra, cropId: before.cropId, kg: before.kg, isActive: before.isActive },
        { campaignId: updated.campaignId, zafra: updated.zafra, cropId: updated.cropId, kg: updated.kg, isActive: updated.isActive },
        delivered,
      );
      if (changes.length) await this.stock.commitCropWithin(tx, owner, changes);
      return updated;
    });
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /** Company, crop, destination and third parties of the contract, those that come. */
  private async assertReferences(accountId: string, dto: UpdateContractSaleCerealDto, tx: Tx): Promise<void> {
    if (dto.companyId !== undefined && !(await this.contracts.companyExists(accountId, dto.companyId, tx))) {
      throw invalidReference('La sociedad indicada');
    }
    if (dto.cropId !== undefined && !(await this.contracts.cropExists(dto.cropId, tx))) {
      throw new BusinessException(BusinessErrorCode.INVALID_REFERENCE, 'El cultivo indicado no existe', HttpStatus.BAD_REQUEST);
    }
    const destinationId = ref(dto.destinationId);
    if (destinationId && !(await this.contracts.originDestinationExists(accountId, destinationId, tx))) {
      throw invalidReference('El destino indicado');
    }
    const parties = [...new Set(PARTY_KEYS.map((key) => ref(dto[key])).filter((v): v is string => !!v))];
    if (parties.length && (await this.contracts.socialEntitiesOf(accountId, parties, tx)).length !== parties.length) {
      throw invalidReference('El tercero indicado');
    }
  }
}
