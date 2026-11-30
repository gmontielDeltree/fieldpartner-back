import { Prisma, WithdrawalState } from '@prisma/client';
import { assertNewItem, pendingOf, planWithdrawal, stateOf, toAmount } from './withdrawal-order.rules';

const D = (n: number) => new Prisma.Decimal(n);
const item = (id: string, original: number, withdrawn = 0) => ({
  id,
  originalAmount: D(original),
  withdrawnAmount: D(withdrawn),
});
const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e: any) {
    return e.getResponse().code;
  }
};

describe('withdrawal order rules', () => {
  it('pending is asked − withdrawn, never negative', () => {
    expect(pendingOf(item('a', 10, 4)).toNumber()).toBe(6);
    expect(pendingOf(item('a', 10, 12)).toNumber()).toBe(0);
  });

  it('state: PENDING with nothing withdrawn, PARTIAL in between, COMPLETED only with every line done', () => {
    expect(stateOf([item('a', 10), item('b', 5)])).toBe(WithdrawalState.PENDING);
    expect(stateOf([item('a', 10, 10), item('b', 5)])).toBe(WithdrawalState.PARTIAL);
    expect(stateOf([item('a', 10, 10), item('b', 5, 5)])).toBe(WithdrawalState.COMPLETED);
    // An order without lines is not "completed": nothing backs it.
    expect(stateOf([])).toBe(WithdrawalState.PENDING);
  });

  it('decimals add up exactly (0.1 + 0.2 leaves the line withdrawn)', () => {
    const plan = planWithdrawal([item('a', 0.3)], [
      { itemId: 'a', amount: 0.1 },
      { itemId: 'a', amount: 0.2 },
    ]);
    const withdrawn = plan.get('a') as Prisma.Decimal;
    expect(withdrawn.toNumber()).toBe(0.3);
    expect(stateOf([{ originalAmount: D(0.3), withdrawnAmount: withdrawn }])).toBe(WithdrawalState.COMPLETED);
  });

  it('the same line twice adds up and may not pass what is pending (409)', () => {
    expect(
      codeOf(() =>
        planWithdrawal([item('a', 10, 4)], [
          { itemId: 'a', amount: 4 },
          { itemId: 'a', amount: 3 },
        ]),
      ),
    ).toBe('WITHDRAWAL_EXCEEDS_PENDING');
    expect(planWithdrawal([item('a', 10, 4)], [{ itemId: 'a', amount: 6 }]).get('a')?.toNumber()).toBe(6);
  });

  it('a line of another order is a bad reference (400)', () => {
    expect(codeOf(() => planWithdrawal([item('a', 10)], [{ itemId: 'zzz', amount: 1 }]))).toBe('INVALID_REFERENCE');
  });

  it('a new line cannot be born more withdrawn than asked', () => {
    expect(codeOf(() => assertNewItem(D(5), D(6)))).toBe('WITHDRAWAL_EXCEEDS_PENDING');
    expect(codeOf(() => assertNewItem(D(5), D(5)))).toBe('no error');
  });

  it('amounts keep 4 places, like the columns', () => {
    expect(toAmount(1.234567).toString()).toBe('1.2346');
  });
});
