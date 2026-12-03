import { Prisma } from '@prisma/client';
import {
  activationChanges,
  assertDeliveriesWithin,
  commitChanges,
  contractAmounts,
  contractZafra,
  planDeliveryDates,
} from './contract-sale-cereal.rules';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e) {
    return (e as { getResponse: () => { code: string } }).getResponse().code;
  }
};

describe('contract-sale-cereal rules (KAN-73)', () => {
  it('amounts: kg / 100 × quintal quote and kg × USD per kg; without a quote, no amount', () => {
    const amounts = contractAmounts({ kg: 30000, quintalQuote: 25000.5, usdQuote: 0.31 });
    expect(amounts.amountValue?.toNumber()).toBe(7500150);
    expect(amounts.valueUsdQuote?.toNumber()).toBe(9300);
    expect(contractAmounts({ kg: 100 })).toEqual({ amountValue: null, valueUsdQuote: null });
  });

  it('zafra: optional, but when it comes it is one of the campaign', () => {
    expect(contractZafra(['2026'], undefined)).toBe('');
    expect(contractZafra([], '  ')).toBe('');
    expect(contractZafra(['2026', '2027'], ' 2027 ')).toBe('2027');
    expect(codeOf(() => contractZafra(['2026'], '2030'))).toBe('INVALID_REFERENCE');
  });

  it('delivery dates: keeps the ones with id, adds the new ones and deletes the missing ones', () => {
    const plan = planDeliveryDates(
      ['d1', 'd2', 'd3'],
      [
        { id: 'd2', deliveryDate: '2027-03-01', kg: 1000 },
        { deliveryDate: '2027-04-01', kg: 500.12345 },
      ],
    );
    expect(plan.update).toEqual([{ id: 'd2', deliveryDate: '2027-03-01', kg: new Prisma.Decimal(1000) }]);
    expect(plan.create.map((d) => d.kg.toNumber())).toEqual([500.1235]);
    expect(plan.deleteIds).toEqual(['d1', 'd3']);
  });

  it('delivery dates: an id of another contract, or repeated, is a 400', () => {
    expect(codeOf(() => planDeliveryDates(['d1'], [{ id: 'x', deliveryDate: '2027-03-01', kg: 1 }]))).toBe(
      'INVALID_REFERENCE',
    );
    const twice = [
      { id: 'd1', deliveryDate: '2027-03-01', kg: 1 },
      { id: 'd1', deliveryDate: '2027-03-02', kg: 1 },
    ];
    expect(codeOf(() => planDeliveryDates(['d1'], twice))).toBe('VALIDATION_ERROR');
  });

  it('delivery dates add up to at most the contract kg', () => {
    expect(codeOf(() => assertDeliveriesWithin(1000, [400, 600]))).toBe('no error');
    expect(codeOf(() => assertDeliveriesWithin(1000, [400, 600.0001]))).toBe('DELIVERY_EXCEEDS_CONTRACT');
  });

  it('committed kg of an edit: out with the old, in with the new', () => {
    const changes = commitChanges(
      { campaignId: 'c1', zafra: '', cropId: 'soja', kg: 1000 },
      { campaignId: 'c2', zafra: '2026', cropId: 'soja', kg: 1200 },
    );
    expect(changes.map((c) => [c.campaignId, c.zafra, Number(c.deltaKg)])).toEqual([
      ['c1', '', -1000],
      ['c2', '2026', 1200],
    ]);
    expect(commitChanges(null, { campaignId: 'c1', zafra: '', cropId: 'soja', kg: 5 }).map((c) => Number(c.deltaKg))).toEqual([5]);
  });

  it('activation: withdraw releases kg − delivered (never negative), reactivate commits it again, inactive commits nothing', () => {
    const part = { campaignId: 'c1', zafra: '', cropId: 'soja', kg: 1000 };
    const kgOf = (changes: { deltaKg: unknown }[]) => changes.map((c) => Number(c.deltaKg));
    expect(kgOf(activationChanges({ ...part, isActive: true }, { ...part, isActive: false }, 250))).toEqual([-750]);
    expect(activationChanges({ ...part, isActive: true }, { ...part, isActive: false }, 5000)).toEqual([]);
    expect(kgOf(activationChanges({ ...part, isActive: false }, { ...part, kg: 1200, isActive: true }, 250))).toEqual([950]);
    expect(activationChanges({ ...part, isActive: false }, { ...part, isActive: false }, 0)).toEqual([]);
    expect(kgOf(activationChanges({ ...part, isActive: true }, { ...part, kg: 1500, isActive: true }, 0))).toEqual([-1000, 1500]);
  });
});
