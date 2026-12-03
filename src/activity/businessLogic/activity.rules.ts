import { HttpStatus } from '@nestjs/common';
import { ActivityStatus, ActivityType, CampaignState, Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/** Crop cycle and activity rules (KAN-76) as pure functions. */

type Decimal = Prisma.Decimal;
type Value = Prisma.Decimal.Value | null | undefined;
const D = (value: Value) => new Prisma.Decimal(value ?? 0);
export const round4 = (value: Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

const conflict = (code: BusinessErrorCode, message: string, details?: unknown) =>
  new BusinessException(code, message, HttpStatus.CONFLICT, details);
const badRequest = (code: BusinessErrorCode, message: string, details?: unknown) =>
  new BusinessException(code, message, HttpStatus.BAD_REQUEST, details);

// ── Lines ────────────────────────────────────────────────────────────────────

/** Supply: the total as it comes or dose × hectares; cost = total × unit price. */
export function supplyAmounts(line: { dosePerHa: Value; totalQuantity?: Value; hectares?: Value; unitPrice?: Value }, activityHectares: Value) {
  const hectares = line.hectares ?? activityHectares;
  const totalQuantity =
    line.totalQuantity !== null && line.totalQuantity !== undefined ? round4(D(line.totalQuantity)) : round4(D(line.dosePerHa).times(D(hectares)));
  return { totalQuantity, totalCost: round4(totalQuantity.times(D(line.unitPrice))) };
}

/** Service: units × unit price. */
export const serviceCost = (line: { units: Value; unitPrice: Value }) => round4(D(line.units).times(D(line.unitPrice)));

/** Labor total: its supplies plus its services. */
export const activityTotal = (costs: Decimal[]) => costs.reduce((sum, c) => sum.plus(c), new Prisma.Decimal(0));

// ── States ───────────────────────────────────────────────────────────────────

export function assertCampaignOpen(campaign: { name: string; state: CampaignState }): void {
  if (campaign.state === CampaignState.CLOSED) {
    throw conflict(BusinessErrorCode.CAMPAIGN_CLOSED, `La campaña ${campaign.name} está cerrada: su plan y sus labores no se pueden modificar`);
  }
}

/** An executed labor is read-only. */
export function assertNotExecuted(activity: { status: ActivityStatus }): void {
  if (activity.status === ActivityStatus.EXECUTED) {
    throw conflict(BusinessErrorCode.ACTIVITY_EXECUTED, 'La labor ya está ejecutada: no se puede modificar');
  }
}

/** At most one HARVEST per cycle (`others` = the other labors of the cycle). */
export function assertSingleHarvest(type: ActivityType, others: { type: ActivityType }[]): void {
  if (type === ActivityType.HARVEST && others.some((a) => a.type === ActivityType.HARVEST)) {
    throw conflict(BusinessErrorCode.CYCLE_ALREADY_HAS_HARVEST, 'El ciclo ya tiene una cosecha');
  }
}

/** A cycle with labors scheduled or executed keeps them (and itself). */
export function assertCycleDeletable(activities: { status: ActivityStatus }[]): void {
  const busy = activities.filter((a) => a.status !== ActivityStatus.PLANNED).length;
  if (busy) {
    throw conflict(BusinessErrorCode.CYCLE_HAS_ACTIVITIES, `El ciclo tiene ${busy} labores programadas o ejecutadas`, { count: busy });
  }
}

// ── Cycles ───────────────────────────────────────────────────────────────────

/** Optional zafra: when it comes, one of the campaign's. */
export function cycleZafra(campaignZafras: string[], zafra?: string | null): string {
  const value = (zafra ?? '').trim();
  if (value && !campaignZafras.includes(value)) {
    throw badRequest(BusinessErrorCode.INVALID_REFERENCE, `La zafra ${value} no es de la campaña`);
  }
  return value;
}

/** Start not after end. */
export function assertRange(start: Date | null, end: Date | null): void {
  if (start && end && start > end) {
    throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'La fecha de inicio del ciclo es posterior a la de fin');
  }
}

/** Closed ranges overlap (a cycle without both dates never overlaps). */
export const rangesOverlap = (a: { start: Date | null; end: Date | null }, b: { start: Date | null; end: Date | null }) =>
  !!(a.start && a.end && b.start && b.end && a.start <= b.end && b.start <= a.end);

export function assertNoOverlap(
  range: { start: Date | null; end: Date | null },
  others: { id: string; startDate: Date | null; endDate: Date | null }[],
): void {
  const clash = others.filter((o) => rangesOverlap(range, { start: o.startDate, end: o.endDate }));
  if (clash.length) {
    throw conflict(BusinessErrorCode.CYCLE_OVERLAPS, 'Las fechas se superponen con otro ciclo del lote en la campaña', {
      cycleIds: clash.map((c) => c.id),
    });
  }
}

/** Copying a plan: the zafras go by position (the campaigns must have as many). */
export function zafraMap(from: string[], to: string[]): Map<string, string> {
  if (from.length !== to.length) {
    throw badRequest(BusinessErrorCode.VALIDATION_ERROR, 'Las campañas deben tener la misma cantidad de zafras');
  }
  return new Map([['', ''], ...from.map((z, i) => [z, to[i]] as [string, string])]);
}

/** Hectares of a lot: the declared ones, or the geometric ones. */
export const lotHectares = (lot: { declaredHectares: number | null; hectares: number | null }) => lot.declaredHectares ?? lot.hectares ?? 0;

/** Scale factor between two lots (1 when the source has no area). */
export const scaleOf = (sourceHa: number, targetHa: number) => (sourceHa > 0 ? targetHa / sourceHa : 1);

// ── Reservation of a scheduled labor (one withdrawal order) ─────────────────

/** A line of the labor's withdrawal order. */
export interface OrderItem {
  inputId: string;
  depositId: string;
  location: string;
  nroLot: string;
  originalAmount: number;
}

/** The order's header fields that follow the labor (a change re-creates the order). */
export interface OrderHeader {
  campaignId: string;
  zafra: string | null;
  contractorId: string | null;
}

const itemKey = (i: { inputId: string; depositId: string; location: string; nroLot: string }) =>
  [i.inputId, i.depositId, i.location, i.nroLot].join('\u0000');

/**
 * What a SCHEDULED labor reserves: its supplies with a deposit and a quantity, one line per input +
 * deposit + location + lot number (repeated ones add up). Supplies without a deposit reserve nothing.
 */
export function orderItemsOf(
  supplies: { inputId: string; depositId: string | null; location: string | null; lotNumber: string | null; totalQuantity: Value }[],
): OrderItem[] {
  const sums = new Map<string, { item: Omit<OrderItem, 'originalAmount'>; amount: Decimal }>();
  for (const s of supplies) {
    const amount = D(s.totalQuantity);
    if (!s.depositId || amount.lte(0)) continue;
    const item = { inputId: s.inputId, depositId: s.depositId, location: s.location ?? '', nroLot: s.lotNumber ?? '' };
    const key = itemKey(item);
    sums.set(key, { item, amount: (sums.get(key)?.amount ?? new Prisma.Decimal(0)).plus(amount) });
  }
  return [...sums.values()].map(({ item, amount }) => ({ ...item, originalAmount: amount.toNumber() }));
}

/** The stored order already asks for exactly this (same header and lines): it stays, with its number. */
export function sameOrder(
  order: { campaignId: string | null; zafra: string | null; contractorId: string | null; items: { inputId: string; depositId: string; location: string; nroLot: string; originalAmount: Value }[] },
  header: OrderHeader,
  items: OrderItem[],
): boolean {
  if (order.campaignId !== header.campaignId || (order.zafra ?? '') !== (header.zafra ?? '') || order.contractorId !== header.contractorId) {
    return false;
  }
  if (order.items.length !== items.length) return false;
  const wanted = new Map(items.map((i) => [itemKey(i), D(i.originalAmount)]));
  return order.items.every((i) => wanted.get(itemKey(i))?.equals(D(i.originalAmount)) ?? false);
}

/** An order with withdrawals already took stock out: the labor's supplies cannot change (nor it be unscheduled or deleted). */
export function assertOrderUntouched(order: { orderNumber: number; items: { withdrawnAmount: Value }[] }): void {
  if (order.items.some((i) => D(i.withdrawnAmount).gt(0))) {
    throw conflict(
      BusinessErrorCode.ACTIVITY_ORDER_STARTED,
      `La orden de retiro N° ${order.orderNumber} de la labor ya tiene retiros: sus insumos no se pueden cambiar`,
      { orderNumber: order.orderNumber },
    );
  }
}

/** The labor's name on its withdrawal order (the screens show the legacy Spanish names). */
export const LABOR_LABEL: Record<ActivityType, string> = {
  PREPARATION: 'preparado',
  SOWING: 'siembra',
  APPLICATION: 'aplicacion',
  HARVEST: 'cosecha',
  OTHER: 'otra',
};

/** The cycle that a labor of a given date takes among those with the same keys: the one whose dates hold it, else the oldest. */
export function pickCycle<T extends { id: string; startDate: Date | null; endDate: Date | null }>(cycles: T[], date: Date | null): T | null {
  const holds = (c: T) => !!date && (!c.startDate || c.startDate <= date) && (!c.endDate || date <= c.endDate);
  return cycles.find(holds) ?? cycles[0] ?? null;
}
