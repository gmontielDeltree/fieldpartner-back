import { HttpStatus } from '@nestjs/common';
import { CampaignState, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../exceptions/business.exception';
import { LotRecordRepository } from './lot-record.repository';

/** Rules shared by field tours and soil analyses of a lot (KAN-76 phase 4). */

type Tx = Prisma.TransactionClient;

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

/** A closed campaign is read-only: what hangs from it cannot be created, edited or deleted (409). */
export function assertCampaignOpen(campaign: { name: string; state: CampaignState } | null, what: string): void {
  if (campaign?.state === CampaignState.CLOSED) {
    throw new BusinessException(
      BusinessErrorCode.CAMPAIGN_CLOSED,
      `La campaña ${campaign.name} está cerrada: ${what} no se pueden modificar`,
      HttpStatus.CONFLICT,
    );
  }
}

/**
 * The lot and the campaign (optional) of a record: of the account (400 INVALID_REFERENCE) and the campaign
 * open (409 CAMPAIGN_CLOSED). `what` names the records in the message.
 */
export async function assertLotAndCampaign(
  refs: LotRecordRepository,
  tx: Tx,
  accountId: string,
  dto: { lotId?: string; campaignId?: string | null },
  what: string,
): Promise<void> {
  if (dto.lotId !== undefined && !(await refs.lotOf(accountId, dto.lotId, tx))) throw invalidReference('El lote indicado');
  if (dto.campaignId) {
    const campaign = await refs.campaignOf(accountId, dto.campaignId, tx);
    if (!campaign) throw invalidReference('La campaña indicada');
    assertCampaignOpen(campaign, what);
  }
}
