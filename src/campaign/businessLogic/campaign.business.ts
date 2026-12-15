import { HttpStatus, Injectable } from '@nestjs/common';
import { ActivityStatus, CampaignState, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CampaignRepository } from '../campaign.repository';
import { CampaignDto } from '../dto/campaign.dto';
import { CreateCampaignDto } from '../dto/create-campaign.dto';
import { UpdateCampaignDto } from '../dto/update-campaign.dto';

export interface CampaignReferences {
  zoneId?: string | null;
  lotLayoutId?: string | null;
}

@Injectable()
export class CampaignBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly campaignRepository: CampaignRepository,
  ) {}

  /**
   * Every campaign works on a lot layout (KAN-65). "Continue" = pass the source campaign's
   * `lotLayoutId` (shared); without one ("independent", or the account's first campaign) an
   * empty layout named after the campaign is created in the same transaction.
   */
  create(accountId: string, dto: CreateCampaignDto): Promise<CampaignDto> {
    return this.prisma.$transaction(async (tx) => {
      const lotLayoutId =
        dto.lotLayoutId ??
        (await tx.lotLayout.create({ data: { accountId, name: dto.name }, select: { id: true } })).id;
      const created = await this.campaignRepository.create(accountId, { ...dto, lotLayoutId }, tx);
      await this.lockLayoutIfClosed(created, tx);
      return created;
    });
  }

  /**
   * Edits a campaign in one transaction (the row locked). Closing it (→ CLOSED) is refused while it
   * has labors PLANNED or SCHEDULED: the front rule of November ("no se cierra con labores
   * planificadas o pendientes"), and a SCHEDULED labor of a closed campaign keeps its stock reserved
   * with no way out (a closed campaign is read-only). Closing also locks its layout, in the same
   * transaction.
   */
  update(
    current: { id: string; name: string; state: CampaignState; zafras: string[] },
    dto: UpdateCampaignDto,
  ): Promise<CampaignDto> {
    // A closed campaign is history: it is not reopened (front rule, decided 03-12-2026).
    if (current.state === CampaignState.CLOSED && dto.state !== undefined && dto.state !== CampaignState.CLOSED) {
      throw new BusinessException(
        BusinessErrorCode.CAMPAIGN_CLOSED,
        `La campaña ${current.name} está cerrada y no se reabre`,
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const closing = dto.state === CampaignState.CLOSED && current.state !== CampaignState.CLOSED;
      const removedZafras = dto.zafras ? current.zafras.filter((z) => !dto.zafras?.includes(z)) : [];
      if (closing || removedZafras.length) {
        await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${current.id} FOR UPDATE`;
      }
      if (closing) await this.assertClosable(current, tx);
      if (removedZafras.length) await this.assertZafrasUnused(current.id, removedZafras, tx);
      const updated = await this.campaignRepository.update(current.id, dto, tx);
      await this.lockLayoutIfClosed(updated, tx);
      return updated;
    });
  }

  /**
   * A zafra taken out of the campaign must not be used by its crop cycles or sale contracts (409
   * CAMPAIGN_ZAFRA_IN_USE with what uses it). Stock rows and field exits keep their zafra as history.
   */
  private async assertZafrasUnused(campaignId: string, zafras: string[], tx: Prisma.TransactionClient): Promise<void> {
    const [cropCycles, saleContracts] = await Promise.all([
      tx.cropCycle.findMany({ where: { campaignId, zafra: { in: zafras } }, select: { id: true, zafra: true, lotId: true } }),
      tx.contractSaleCereal.findMany({ where: { campaignId, zafra: { in: zafras } }, select: { id: true, zafra: true, contractNumber: true } }),
    ]);
    if (cropCycles.length || saleContracts.length) {
      throw new BusinessException(
        BusinessErrorCode.CAMPAIGN_ZAFRA_IN_USE,
        `No se puede sacar la zafra ${zafras.join(', ')}: la usan ${cropCycles.length} ciclos y ${saleContracts.length} contratos de venta`,
        HttpStatus.CONFLICT,
        { zafras, cropCycles, saleContracts },
      );
    }
  }

  /** 409 CAMPAIGN_HAS_PENDING_ACTIVITIES with how many labors are still planned / scheduled. */
  private async assertClosable(campaign: { id: string; name: string }, tx: Prisma.TransactionClient): Promise<void> {
    const pending = (status: ActivityStatus) => tx.activity.count({ where: { cycle: { campaignId: campaign.id }, status } });
    const [planned, scheduled] = await Promise.all([pending(ActivityStatus.PLANNED), pending(ActivityStatus.SCHEDULED)]);
    if (planned + scheduled > 0) {
      throw new BusinessException(
        BusinessErrorCode.CAMPAIGN_HAS_PENDING_ACTIVITIES,
        `No se puede cerrar la campaña ${campaign.name}: tiene ${planned} labores planificadas y ${scheduled} programadas sin ejecutar`,
        HttpStatus.CONFLICT,
        { planned, scheduled },
      );
    }
  }

  /**
   * Deleting a campaign also deletes its layout when nothing else uses it: no other campaign
   * and no lots (an empty layout created for it). Layouts with lots are kept.
   */
  remove(campaign: { id: string; lotLayoutId: string }): Promise<CampaignDto> {
    return this.prisma.$transaction(async (tx) => {
      const removed = await this.campaignRepository.remove(campaign.id, tx);
      await tx.lotLayout.deleteMany({
        where: { id: campaign.lotLayoutId, campaigns: { none: {} }, lots: { none: {} } },
      });
      return removed;
    });
  }

  /**
   * A campaign may only point to a zone or lot layout of its own account.
   * Without this check a caller could attach another account's records by id (IDOR).
   */
  async assertReferencesInAccount(accountId: string, refs: CampaignReferences): Promise<void> {
    const checks: Array<[string, Promise<number>]> = [];
    if (refs.zoneId) {
      checks.push(['La zona indicada', this.prisma.zone.count({ where: { id: refs.zoneId, accountId } })]);
    }
    if (refs.lotLayoutId) {
      checks.push([
        'El layout de lotes indicado',
        this.prisma.lotLayout.count({ where: { id: refs.lotLayoutId, accountId } }),
      ]);
    }

    for (const [label, count] of checks) {
      if ((await count) === 0) {
        throw new BusinessException(
          BusinessErrorCode.INVALID_REFERENCE,
          `${label} no existe en la cuenta`,
          HttpStatus.BAD_REQUEST,
        );
      }
    }
  }

  /** A closed campaign is history: it keeps its lot layout (KAN-65). */
  assertLayoutChangeAllowed(
    current: { state: CampaignState; lotLayoutId: string | null },
    next: { lotLayoutId?: string | null },
  ): void {
    const changes = next.lotLayoutId !== undefined && next.lotLayoutId !== current.lotLayoutId;
    if (changes && current.state === CampaignState.CLOSED) {
      throw new BusinessException(
        BusinessErrorCode.LOT_LAYOUT_LOCKED,
        'Una campaña cerrada conserva su layout de lotes',
        HttpStatus.CONFLICT,
      );
    }
  }

  /**
   * Closing a campaign locks its layout: from then on edits from open campaigns that share it
   * work on a copy (see LotLayoutBusiness.writableLayout).
   */
  async lockLayoutIfClosed(
    campaign: { state: CampaignState; lotLayoutId: string | null },
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    if (campaign.state !== CampaignState.CLOSED || !campaign.lotLayoutId) return;
    await db.lotLayout.updateMany({
      where: { id: campaign.lotLayoutId, lockedAt: null },
      data: { lockedAt: new Date() },
    });
  }
}
