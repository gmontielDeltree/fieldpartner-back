import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CampaignInfo, CropCycleRepository, CycleToCopy, LotInfo } from '../crop-cycle.repository';
import { ActivityRepository } from '../activity.repository';
import { ActivityCycleKeyDto } from '../dto/activity-input.dto';
import {
  CopyCampaignPlanDto,
  CreateCropCycleDto,
  CropCycleValuationDto,
  ReplicateLotPlanDto,
  UpdateCropCycleDto,
} from '../dto/crop-cycle-input.dto';
import { CropCycleRow } from '../dto/crop-cycle.dto';
import { toActivityDto } from '../dto/activity.dto';
import {
  assertCampaignOpen,
  assertCycleDeletable,
  assertNoOverlap,
  assertRange,
  cycleZafra,
  lotHectares,
  pickCycle,
  scaleOf,
  zafraMap,
} from './activity.rules';
import { copyBody, createData, day } from './activity-data';

type Tx = Prisma.TransactionClient;

const badRequest = (code: BusinessErrorCode, message: string, details?: unknown) =>
  new BusinessException(code, message, HttpStatus.BAD_REQUEST, details);
const invalidReference = (label: string, details?: unknown) =>
  badRequest(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, details);

const ref = (value?: string | null) => (value ?? '').trim() || null;
const uniq = (values: string[]) => [...new Set(values)];

/** A lot usable by the campaign's plan: of its lot layout and not archived. */
const inLayout = (lot: LotInfo | null, campaign: CampaignInfo) => !!lot && lot.layoutId === campaign.lotLayoutId && !lot.archivedAt;

/**
 * Crop cycles (KAN-76): the cycles of a lot in a campaign do not overlap (checked with the lot
 * locked), the lot is of the campaign's lot layout and a closed campaign is read-only. Copying a
 * plan (to another campaign or to other lots) creates PLANNED labors, never valued.
 */
@Injectable()
export class CropCycleBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cycles: CropCycleRepository,
    private readonly activities: ActivityRepository,
  ) {}

  async create(accountId: string, dto: CreateCropCycleDto): Promise<CropCycleRow> {
    return this.prisma.$transaction(async (tx) => {
      const campaign = await this.openCampaign(accountId, dto.campaignId, tx);
      const zafra = cycleZafra(campaign.zafras, dto.zafra);
      const lot = await this.cycles.lotOf(dto.lotId, tx);
      if (!inLayout(lot, campaign)) throw this.lotNotInCampaign();
      await this.assertCrop(dto.cropId, tx);
      const range = { start: day(dto.startDate), end: day(dto.endDate) };
      assertRange(range.start, range.end);
      await this.cycles.lockLot(dto.lotId, tx);
      assertNoOverlap(range, await this.cycles.cyclesOfLot(campaign.id, dto.lotId, null, tx));
      return this.cycles.create(
        { accountId, campaignId: campaign.id, zafra, lotId: dto.lotId, cropId: ref(dto.cropId), startDate: range.start, endDate: range.end },
        tx,
      );
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's cycle is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateCropCycleDto): Promise<CropCycleRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockedCycle(id, accountId, tx);
      const campaign = await this.openCampaign(before.accountId, before.campaignId, tx);
      const zafra = cycleZafra(campaign.zafras, dto.zafra !== undefined ? dto.zafra : before.zafra);
      if (dto.cropId !== undefined) await this.assertCrop(dto.cropId, tx);
      const range = {
        start: dto.startDate !== undefined ? day(dto.startDate) : before.startDate,
        end: dto.endDate !== undefined ? day(dto.endDate) : before.endDate,
      };
      assertRange(range.start, range.end);
      await this.cycles.lockLot(before.lotId, tx);
      assertNoOverlap(range, await this.cycles.cyclesOfLot(before.campaignId, before.lotId, id, tx));
      return this.cycles.update(
        id,
        { zafra, startDate: range.start, endDate: range.end, ...(dto.cropId !== undefined && { cropId: ref(dto.cropId) }) },
        tx,
      );
    });
  }

  /** With its PLANNED labors; scheduled or executed ones keep the cycle (409). */
  async remove(id: string, accountId: string | undefined): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.cycles.lockActivitiesOf(id, tx);
      const before = await this.lockedCycle(id, accountId, tx);
      await this.openCampaign(before.accountId, before.campaignId, tx);
      assertCycleDeletable(await this.cycles.activitiesOf(id, tx));
      await this.cycles.remove(id, tx);
    });
  }

  /** Sets the annual plan valuation; the price lists that come replace the stored ones. */
  async setValuation(id: string, accountId: string | undefined, dto: CropCycleValuationDto): Promise<CropCycleRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockedCycle(id, accountId, tx);
      await this.openCampaign(before.accountId, before.campaignId, tx);
      const supplyIds = uniq((dto.supplyPrices ?? []).map((p) => p.itemId));
      if (supplyIds.length !== (dto.supplyPrices ?? []).length) throw this.repeatedPrice();
      if (supplyIds.length && (await this.cycles.inputsOf(before.accountId, supplyIds, tx)).length !== supplyIds.length) {
        throw invalidReference('El insumo indicado');
      }
      const serviceIds = uniq((dto.servicePrices ?? []).map((p) => p.itemId));
      if (serviceIds.length !== (dto.servicePrices ?? []).length) throw this.repeatedPrice();
      if (serviceIds.length && (await this.cycles.laborServicesOf(before.accountId, serviceIds, tx)).length !== serviceIds.length) {
        throw invalidReference('El servicio de labor indicado');
      }
      return this.cycles.update(
        id,
        {
          historicalYield: dto.historicalYield ?? null,
          alternativeCurrency: ref(dto.alternativeCurrency),
          alternativeRate: dto.alternativeRate ?? null,
          alternativeOperation: dto.alternativeOperation ?? null,
          futurePrice: dto.futurePrice ?? null,
          isValued: true,
          ...(dto.supplyPrices && {
            supplyPrices: { deleteMany: {}, create: dto.supplyPrices.map((p) => ({ inputId: p.itemId, unitPrice: p.unitPrice })) },
          }),
          ...(dto.servicePrices && {
            servicePrices: {
              deleteMany: {},
              create: dto.servicePrices.map((p) => ({ laborServiceId: p.itemId, unitPrice: p.unitPrice })),
            },
          }),
        },
        tx,
      );
    });
  }

  /** Back to not valued (the cycle and its plan stay). */
  async clearValuation(id: string, accountId: string | undefined): Promise<CropCycleRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.lockedCycle(id, accountId, tx);
      await this.openCampaign(before.accountId, before.campaignId, tx);
      return this.cycles.update(
        id,
        {
          historicalYield: null,
          alternativeCurrency: null,
          alternativeRate: null,
          alternativeOperation: null,
          futurePrice: null,
          isValued: false,
          supplyPrices: { deleteMany: {} },
          servicePrices: { deleteMany: {} },
        },
        tx,
      );
    });
  }

  /**
   * Copies the plan of a campaign to another one that has none (zafras by position): every cycle
   * whose lot is in the destination's lot layout, with its labors as PLANNED and not valued.
   */
  async copyCampaign(accountId: string, dto: CopyCampaignPlanDto) {
    if (dto.fromCampaignId === dto.toCampaignId) {
      throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'La campaña de origen y la de destino son la misma');
    }
    return this.prisma.$transaction(async (tx) => {
      const from = await this.cycles.campaignOf(accountId, dto.fromCampaignId, tx);
      if (!from) throw invalidReference('La campaña de origen');
      const to = await this.openCampaign(accountId, dto.toCampaignId, tx);
      await this.cycles.lockCampaign(to.id, tx);
      if (await this.cycles.campaignHasCycles(to.id, tx)) {
        throw new BusinessException(BusinessErrorCode.CAMPAIGN_HAS_PLAN, 'La campaña de destino ya tiene planificación', HttpStatus.CONFLICT);
      }
      const zafras = zafraMap(from.zafras, to.zafras);
      const source = await this.cycles.cyclesToCopy({ campaignId: from.id }, tx);
      if (!source.length) throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'La campaña de origen no tiene planificación');

      const lots = new Map((await this.cycles.lotsOf(uniq(source.map((c) => c.lotId)), tx)).map((l) => [l.id, l]));
      const skippedLotIds = uniq(source.filter((c) => !inLayout(lots.get(c.lotId) ?? null, to)).map((c) => c.lotId));
      let activities = 0;
      for (const cycle of source) {
        if (skippedLotIds.includes(cycle.lotId)) continue;
        activities += await this.copyCycle(accountId, cycle, { campaignId: to.id, zafra: zafras.get(cycle.zafra) ?? '' }, 1, undefined, tx);
      }
      return { cycles: source.length - source.filter((c) => skippedLotIds.includes(c.lotId)).length, activities, skippedLotIds };
    });
  }

  /** Copies the cycles of a lot in a campaign to other lots, scaling hectares, supplies and services. */
  async replicateLot(accountId: string, dto: ReplicateLotPlanDto) {
    const targets = uniq(dto.targetLotIds.filter((id) => id !== dto.sourceLotId));
    if (!targets.length) throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'Elegí al menos un lote distinto del de origen');
    return this.prisma.$transaction(async (tx) => {
      const campaign = await this.openCampaign(accountId, dto.campaignId, tx);
      const sourceLot = await this.cycles.lotOf(dto.sourceLotId, tx);
      if (!inLayout(sourceLot, campaign)) throw this.lotNotInCampaign();
      const source = await this.cycles.cyclesToCopy({ campaignId: campaign.id, lotId: dto.sourceLotId }, tx);
      if (!source.length) throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'El lote de origen no tiene planificación en la campaña');

      const lots = await this.cycles.lotsOf(targets, tx);
      const outside = targets.filter((id) => !inLayout(lots.find((l) => l.id === id) ?? null, campaign));
      if (outside.length) throw badRequest(BusinessErrorCode.INVALID_REFERENCE, 'Algún lote no es de la campaña', { lotIds: outside });

      const sourceHa = lotHectares(sourceLot as LotInfo);
      let activities = 0;
      for (const lot of lots.sort((a, b) => (a.id < b.id ? -1 : 1))) {
        await this.cycles.lockLot(lot.id, tx);
        const existing = await this.cycles.cyclesOfLot(campaign.id, lot.id, null, tx);
        for (const cycle of source) assertNoOverlap({ start: cycle.startDate, end: cycle.endDate }, existing);
        const targetHa = lotHectares(lot);
        for (const cycle of source) {
          activities += await this.copyCycle(
            accountId,
            { ...cycle, lotId: lot.id },
            { campaignId: campaign.id, zafra: cycle.zafra },
            scaleOf(sourceHa, targetHa),
            targetHa || undefined,
            tx,
          );
        }
      }
      return { cycles: source.length * lots.length, activities };
    });
  }

  /**
   * The cycle of a labor given by its keys (the lot's agenda, KAN-76 phase 2), inside the labor's
   * transaction: among the cycles of the lot in the campaign with that zafra and crop, the one whose
   * dates hold the labor's date (else the oldest); with none, a new one without dates (it never
   * overlaps). The lot is locked only to create, re-reading first: two agendas saving at once on an
   * empty lot end up in the same cycle.
   */
  async findOrCreateWithin(tx: Tx, accountId: string, key: ActivityCycleKeyDto, date: Date | null): Promise<string> {
    const campaign = await this.openCampaign(accountId, key.campaignId, tx);
    const zafra = cycleZafra(campaign.zafras, key.zafra);
    if (!inLayout(await this.cycles.lotOf(key.lotId, tx), campaign)) throw this.lotNotInCampaign();
    const cropId = ref(key.cropId);
    await this.assertCrop(cropId, tx);
    const keys = { campaignId: campaign.id, lotId: key.lotId, zafra, cropId };

    const found = pickCycle(await this.cycles.cyclesByKey(accountId, keys, tx), date);
    if (found) return found.id;
    await this.cycles.lockLot(key.lotId, tx);
    const raced = pickCycle(await this.cycles.cyclesByKey(accountId, keys, tx), date);
    if (raced) return raced.id;
    return (await this.cycles.create({ accountId, ...keys, startDate: null, endDate: null }, tx)).id;
  }

  // ── internals ─────────────────────────────────────────────────────────────

  private async copyCycle(
    accountId: string,
    cycle: CycleToCopy,
    keys: { campaignId: string; zafra: string },
    scale: number,
    hectares: number | undefined,
    tx: Tx,
  ): Promise<number> {
    const created = await this.cycles.create(
      { accountId, ...keys, lotId: cycle.lotId, cropId: cycle.cropId, startDate: cycle.startDate, endDate: cycle.endDate },
      tx,
    );
    for (const activity of cycle.activities) {
      await this.activities.create({ ...createData(accountId, created.id, copyBody(toActivityDto(activity), scale, hectares)), inPlan: true }, tx);
    }
    return cycle.activities.length;
  }

  private async lockedCycle(id: string, accountId: string | undefined, tx: Tx) {
    const before = await this.cycles.lock(id, accountId, tx);
    if (!before) throw new NotFoundException(`Crop cycle ${id} not found`);
    return before;
  }

  private async openCampaign(accountId: string, campaignId: string, tx: Tx): Promise<CampaignInfo> {
    const campaign = await this.cycles.campaignOf(accountId, campaignId, tx);
    if (!campaign) throw invalidReference('La campaña indicada');
    assertCampaignOpen(campaign);
    return campaign;
  }

  private async assertCrop(cropId: string | null | undefined, tx: Tx): Promise<void> {
    const id = ref(cropId);
    if (id && !(await this.cycles.cropExists(id, tx))) {
      throw badRequest(BusinessErrorCode.INVALID_REFERENCE, 'El cultivo indicado no existe');
    }
  }

  private lotNotInCampaign() {
    return badRequest(BusinessErrorCode.INVALID_REFERENCE, 'El lote no es de la campaña (de su layout de lotes) o está archivado');
  }

  private repeatedPrice() {
    return badRequest(BusinessErrorCode.VALIDATION_ERROR, 'Un ítem tiene más de un precio');
  }
}
