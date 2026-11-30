import { PurchaseOrderItemInputDto } from '../dto/create-purchase-order.dto';

export interface PurchaseOrderTotals {
  subtotal: number;
  taxValue: number;
  otherValue: number;
  totalValue: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** Subtotal = Σ amount × price; tax and other charges are percentages of the subtotal. */
export function computeTotals(
  items: Pick<PurchaseOrderItemInputDto, 'supplyAmount' | 'unitPrice'>[],
  taxPercentage = 0,
  otherPercentage = 0,
): PurchaseOrderTotals {
  const subtotal = cents(items.reduce((sum, item) => sum + item.supplyAmount * item.unitPrice, 0));
  const taxValue = cents((subtotal * taxPercentage) / 100);
  const otherValue = cents((subtotal * otherPercentage) / 100);
  return { subtotal, taxValue, otherValue, totalValue: cents(subtotal + taxValue + otherValue) };
}

/** `YYYY-MM-DD` → Date for a DATE column; `null` clears it, `undefined` leaves it alone. */
export function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === null) return null;
  if (value === undefined) return undefined;
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

/** Today as a DATE (UTC midnight). */
export const today = () => toDate(new Date().toISOString().slice(0, 10));

export const itemRows = (items: PurchaseOrderItemInputDto[]) =>
  items.map((item) => ({
    inputId: item.inputId,
    supplyAmount: item.supplyAmount,
    unitMeasurement: item.unitMeasurement ?? null,
    unitPrice: item.unitPrice,
  }));
