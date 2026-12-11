import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { CropCommitChange } from '../../stock/businessLogic/stock.business';

/**
 * Cereal sale contract rules (KAN-73) as pure functions. Kg and amounts are `Prisma.Decimal`
 * with 4 places, like the crop balances they commit.
 */

type Decimal = Prisma.Decimal;
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const round4 = (value: Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

const badRequest = (code: BusinessErrorCode, message: string, details?: Record<string, unknown>) =>
  new BusinessException(code, message, HttpStatus.BAD_REQUEST, details);

/**
 * The amounts the screen showed, now the back's:
 *   amountValue = kg / 100 × quintalQuote (price per quintal);
 *   valueUsdQuote = kg × usdQuote (USD per kg).
 * Without the quote, no amount.
 */
export function contractAmounts(input: {
  kg: Prisma.Decimal.Value;
  quintalQuote?: Prisma.Decimal.Value | null;
  usdQuote?: Prisma.Decimal.Value | null;
}): { amountValue: Decimal | null; valueUsdQuote: Decimal | null } {
  const kg = D(input.kg);
  return {
    amountValue: input.quintalQuote == null ? null : round4(kg.dividedBy(100).times(D(input.quintalQuote))),
    valueUsdQuote: input.usdQuote == null ? null : round4(kg.times(D(input.usdQuote))),
  };
}

/**
 * The zafra of a contract. The form does not ask for it yet, so it is optional (the committed kg
 * go to the balance without zafra, as before); when it comes it must be one of the campaign's.
 */
export function contractZafra(campaignZafras: string[], zafra?: string | null): string {
  const wanted = (zafra ?? '').trim();
  if (!wanted) return '';
  if (!campaignZafras.map((z) => z.trim()).includes(wanted)) {
    throw badRequest(BusinessErrorCode.INVALID_REFERENCE, `La zafra ${wanted} no es de la campaña`);
  }
  return wanted;
}

export interface DeliveryDateInput {
  id?: string;
  deliveryDate: string;
  kg: number;
}

export interface DeliveryDatePlan {
  create: { deliveryDate: string; kg: Decimal }[];
  update: { id: string; deliveryDate: string; kg: Decimal }[];
  deleteIds: string[];
}

/**
 * What to write for the full list of delivery dates of the edit form: the ones with `id` are
 * dates of this contract (they keep what they delivered), the new ones are created and the
 * missing ones deleted. An `id` that is not of the contract, or repeated, is a 400.
 */
export function planDeliveryDates(existingIds: string[], incoming: DeliveryDateInput[]): DeliveryDatePlan {
  const known = new Set(existingIds);
  const seen = new Set<string>();
  const plan: DeliveryDatePlan = { create: [], update: [], deleteIds: [] };
  for (const item of incoming) {
    const kg = round4(D(item.kg));
    if (!item.id) {
      plan.create.push({ deliveryDate: item.deliveryDate, kg });
      continue;
    }
    if (!known.has(item.id)) {
      throw badRequest(BusinessErrorCode.INVALID_REFERENCE, 'La fecha de entrega no es del contrato', {
        deliveryDateId: item.id,
      });
    }
    if (seen.has(item.id)) {
      throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'La fecha de entrega está repetida', {
        deliveryDateId: item.id,
      });
    }
    seen.add(item.id);
    plan.update.push({ id: item.id, deliveryDate: item.deliveryDate, kg });
  }
  plan.deleteIds = existingIds.filter((id) => !seen.has(id));
  return plan;
}

/** The delivery dates add up to at most the contract's kg (the form already limits it). */
export function assertDeliveriesWithin(contractKg: Prisma.Decimal.Value, kgs: Prisma.Decimal.Value[]): void {
  const total = kgs.reduce<Decimal>((sum, kg) => sum.plus(D(kg)), D(0));
  if (total.greaterThan(D(contractKg))) {
    throw badRequest(
      BusinessErrorCode.DELIVERY_EXCEEDS_CONTRACT,
      'Las fechas de entrega suman más kg que el contrato',
      { contractKg: D(contractKg).toNumber(), deliveryKg: total.toNumber() },
    );
  }
}

export interface CommittedPart {
  campaignId: string;
  zafra: string;
  cropId: string;
  kg: Prisma.Decimal.Value;
}

/**
 * The committed kg of an edit: out with what the contract had, in with what it has now. On the
 * same balance they add up to the difference (StockBusiness.commitCropWithin sums them); when
 * campaign, zafra or crop change they move from one balance to the other.
 */
export function commitChanges(before: CommittedPart | null, after: CommittedPart): CropCommitChange[] {
  const changes: CropCommitChange[] = [];
  if (before) changes.push({ ...before, deltaKg: D(before.kg).negated() });
  changes.push({ ...after, deltaKg: D(after.kg) });
  return changes;
}

/**
 * Committed kg of an edit that may also activate or withdraw the contract (decided 03-12-2026):
 *   - active → active: `commitChanges` (the kg difference, moved if campaign / zafra / crop change);
 *   - active → inactive: releases what is still committed and not delivered (kg − delivered, ≥ 0);
 *     the delivered kg are not touched;
 *   - inactive → active: commits again kg − delivered (≥ 0) on the contract's balance;
 *   - inactive → inactive: nothing (a withdrawn contract commits nothing).
 */
export function activationChanges(
  before: CommittedPart & { isActive: boolean },
  after: CommittedPart & { isActive: boolean },
  deliveredKg: Prisma.Decimal.Value,
): CropCommitChange[] {
  const pending = (kg: Prisma.Decimal.Value) => Prisma.Decimal.max(0, D(kg).minus(D(deliveredKg)));
  const part = ({ campaignId, zafra, cropId }: CommittedPart) => ({ campaignId, zafra, cropId });
  if (before.isActive && after.isActive) return commitChanges(before, after);
  const kg = before.isActive ? pending(before.kg).negated() : after.isActive ? pending(after.kg) : D(0);
  if (kg.isZero()) return [];
  return [{ ...part(before.isActive ? before : after), deltaKg: kg }];
}

/**
 * Campaign, zafra and crop of a contract with deliveries do not change (decided in the e2e of
 * 2026-12): the delivered kg are in the balance of the documents' field exits (the original campaign
 * + zafra + crop) and moving the contract would split its committed and delivered kg across two
 * balances. 409 CONTRACT_HAS_DELIVERIES; without deliveries the whole contract moves.
 */
export function assertNotMovedWithDeliveries(
  before: Omit<CommittedPart, 'kg'>,
  after: Omit<CommittedPart, 'kg'>,
  deliveredKg: Prisma.Decimal.Value,
): void {
  const moved =
    before.campaignId !== after.campaignId || (before.zafra ?? '') !== (after.zafra ?? '') || before.cropId !== after.cropId;
  if (!moved || D(deliveredKg).lte(0)) return;
  throw new BusinessException(
    BusinessErrorCode.CONTRACT_HAS_DELIVERIES,
    'El contrato ya tiene entregas: no se le puede cambiar la campaña, la zafra ni el cultivo',
    HttpStatus.CONFLICT,
    { deliveredKg: D(deliveredKg).toNumber() },
  );
}
