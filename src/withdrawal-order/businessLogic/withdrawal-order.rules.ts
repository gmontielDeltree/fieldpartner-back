import { HttpStatus } from '@nestjs/common';
import { Prisma, WithdrawalState } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';

/**
 * Withdrawal order rules (KAN-72) as pure functions. What must always hold:
 *   - 0 <= withdrawn <= asked on every line;
 *   - the order is COMPLETED if and only if ALL its lines are withdrawn;
 *   - what the order keeps reserved in stock is the sum of (asked − withdrawn).
 * Amounts are `Prisma.Decimal` with 4 places, like the stock: no float drift.
 */

type Decimal = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);

/** An amount from the API, with the 4 places the columns keep. */
export const toAmount = (value: number | string | Decimal): Decimal =>
  new Prisma.Decimal(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

export interface ItemAmounts {
  id: string;
  originalAmount: Decimal;
  withdrawnAmount: Decimal;
}

/** What is left to withdraw from a line (never negative). */
export const pendingOf = (item: Pick<ItemAmounts, 'originalAmount' | 'withdrawnAmount'>): Decimal =>
  Prisma.Decimal.max(ZERO, item.originalAmount.minus(item.withdrawnAmount));

/** PENDING with nothing withdrawn, COMPLETED with every line withdrawn, PARTIAL in between. */
export function stateOf(items: Pick<ItemAmounts, 'originalAmount' | 'withdrawnAmount'>[]): WithdrawalState {
  if (items.length && items.every((item) => pendingOf(item).isZero())) return WithdrawalState.COMPLETED;
  if (items.some((item) => item.withdrawnAmount.greaterThan(0))) return WithdrawalState.PARTIAL;
  return WithdrawalState.PENDING;
}

const exceeds = (message: string) =>
  new BusinessException(BusinessErrorCode.WITHDRAWAL_EXCEEDS_PENDING, message, HttpStatus.CONFLICT);

/** A new line cannot be born more withdrawn than it asks for. */
export function assertNewItem(originalAmount: Decimal, withdrawnAmount: Decimal): void {
  if (withdrawnAmount.greaterThan(originalAmount)) {
    throw exceeds('Una línea no puede nacer con más retirado que lo pedido');
  }
}

/**
 * How much each line takes in this withdrawal (the same line twice adds up). A line of another
 * order is a bad reference (400); more than what a line has pending is a conflict (409): someone
 * else may have withdrawn in the meantime.
 */
export function planWithdrawal(
  items: ItemAmounts[],
  requested: { itemId: string; amount: number }[],
): Map<string, Decimal> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const asked = new Map<string, Decimal>();
  for (const line of requested) {
    if (!byId.has(line.itemId)) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        `La línea ${line.itemId} no es de esta orden`,
        HttpStatus.BAD_REQUEST,
      );
    }
    asked.set(line.itemId, (asked.get(line.itemId) ?? ZERO).plus(toAmount(line.amount)));
  }
  for (const [itemId, amount] of asked) {
    if (amount.greaterThan(pendingOf(byId.get(itemId) as ItemAmounts))) {
      throw exceeds('Se pide retirar más de lo que falta en la línea');
    }
  }
  return asked;
}
