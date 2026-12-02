import { HttpStatus } from '@nestjs/common';
import { CampaignState, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/**
 * Campaign expense rules (KAN-73) as pure functions. The line totals are the screen's formulas
 * (`campaignExpensesTotals` / `campaignExpensesMachineryCosts` in the front), with 4 decimals.
 */

type Value = Prisma.Decimal.Value | null | undefined;
const D = (value: Value) => new Prisma.Decimal(value ?? 0);
const round4 = (value: Prisma.Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const has = (value: Value) => value !== null && value !== undefined;

/** Input: quantity per ha × hectares × unit value; without a unit value, the total as typed. */
export const inputTotal = (l: { quantityPerHa?: Value; hectares?: Value; unitValue?: Value; totalValue?: Value }) =>
  round4(has(l.unitValue) ? D(l.quantityPerHa).times(D(l.hectares)).times(D(l.unitValue)) : D(l.totalValue));

/** Service: units (the total of the service, not per ha) × unit value. */
export const serviceTotal = (l: { units?: Value; unitValue?: Value; totalValue?: Value }) =>
  round4(has(l.unitValue) ? D(l.units).times(D(l.unitValue)) : D(l.totalValue));

/** Harvest: yield × unit value. */
export const harvestTotal = (l: { yieldQuantity?: Value; unitValue?: Value; totalValue?: Value }) =>
  round4(has(l.unitValue) ? D(l.yieldQuantity).times(D(l.unitValue)) : D(l.totalValue));

/** Cost concept of a machinery: quantity × unit value. */
export const conceptTotal = (c: { quantity?: Value; unitValue?: Value }) => round4(D(c.quantity).times(D(c.unitValue)));

/** Machinery: the sum of its concepts. */
export const machineryTotal = (m: { concepts?: { quantity?: Value; unitValue?: Value }[] }) =>
  (m.concepts ?? []).reduce((sum, c) => sum.plus(conceptTotal(c)), new Prisma.Decimal(0));

/** A closed campaign is read-only for its expenses. */
export function assertCampaignOpen(campaign: { name: string; state: CampaignState }): void {
  if (campaign.state === CampaignState.CLOSED) {
    throw new BusinessException(
      BusinessErrorCode.CAMPAIGN_CLOSED,
      `La campaña ${campaign.name} está cerrada: sus gastos no se pueden modificar`,
      HttpStatus.CONFLICT,
    );
  }
}

/** Optional zafra: when it comes, one of the campaign's. */
export function expenseZafra(campaignZafras: string[], zafra?: string | null): string {
  const value = (zafra ?? '').trim();
  if (value && !campaignZafras.includes(value)) {
    throw new BusinessException(
      BusinessErrorCode.INVALID_REFERENCE,
      `La zafra ${value} no es de la campaña`,
      HttpStatus.BAD_REQUEST,
    );
  }
  return value;
}
