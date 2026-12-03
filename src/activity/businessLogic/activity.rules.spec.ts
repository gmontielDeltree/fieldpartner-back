import { ActivityStatus, ActivityType, CampaignState, Prisma } from '@prisma/client';
import {
  assertCampaignOpen,
  assertCycleDeletable,
  assertNoOverlap,
  assertNotExecuted,
  assertOrderUntouched,
  assertRange,
  assertSingleHarvest,
  cycleZafra,
  lotHectares,
  orderItemsOf,
  pickCycle,
  rangesOverlap,
  sameOrder,
  scaleOf,
  serviceCost,
  supplyAmounts,
  zafraMap,
} from './activity.rules';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e: any) {
    return e.getResponse?.().code ?? e.constructor.name;
  }
};
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('activity rules (KAN-76)', () => {
  it('supply: total as it comes or dose × hectares (the line ones first); cost = total × price', () => {
    expect(supplyAmounts({ dosePerHa: 2, unitPrice: 10 }, 40)).toEqual(
      expect.objectContaining({ totalQuantity: expect.anything(), totalCost: expect.anything() }),
    );
    const a = supplyAmounts({ dosePerHa: 2, unitPrice: 10 }, 40);
    expect([a.totalQuantity.toNumber(), a.totalCost.toNumber()]).toEqual([80, 800]);
    const b = supplyAmounts({ dosePerHa: 2, totalQuantity: 75, unitPrice: 10 }, 40);
    expect([b.totalQuantity.toNumber(), b.totalCost.toNumber()]).toEqual([75, 750]);
    expect(supplyAmounts({ dosePerHa: 1.5, hectares: 10 }, 40).totalQuantity.toNumber()).toBe(15);
    expect(supplyAmounts({ dosePerHa: 1 }, null).totalCost.toNumber()).toBe(0);
    expect(serviceCost({ units: 40, unitPrice: 12.5 }).toNumber()).toBe(500);
  });

  it('states: closed campaign, executed labor, single harvest, deletable cycle', () => {
    expect(codeOf(() => assertCampaignOpen({ name: 'X', state: CampaignState.CLOSED }))).toBe('CAMPAIGN_CLOSED');
    expect(codeOf(() => assertCampaignOpen({ name: 'X', state: CampaignState.ACTIVE }))).toBe('no error');
    expect(codeOf(() => assertNotExecuted({ status: ActivityStatus.EXECUTED }))).toBe('ACTIVITY_EXECUTED');
    expect(codeOf(() => assertNotExecuted({ status: ActivityStatus.SCHEDULED }))).toBe('no error');
    expect(codeOf(() => assertSingleHarvest(ActivityType.HARVEST, [{ type: ActivityType.HARVEST }]))).toBe('CYCLE_ALREADY_HAS_HARVEST');
    expect(codeOf(() => assertSingleHarvest(ActivityType.SOWING, [{ type: ActivityType.HARVEST }]))).toBe('no error');
    expect(codeOf(() => assertCycleDeletable([{ status: ActivityStatus.PLANNED }]))).toBe('no error');
    expect(codeOf(() => assertCycleDeletable([{ status: ActivityStatus.SCHEDULED }]))).toBe('CYCLE_HAS_ACTIVITIES');
  });

  it('cycles: zafra of the campaign, range in order, no overlap (inclusive; without dates never)', () => {
    expect(cycleZafra(['2026'], ' 2026 ')).toBe('2026');
    expect(codeOf(() => cycleZafra(['2026'], '2027'))).toBe('INVALID_REFERENCE');
    expect(codeOf(() => assertRange(d('2026-05-01'), d('2026-04-01')))).toBe('VALIDATION_ERROR');
    expect(rangesOverlap({ start: d('2026-01-01'), end: d('2026-03-01') }, { start: d('2026-03-01'), end: d('2026-06-01') })).toBe(true);
    expect(rangesOverlap({ start: d('2026-01-01'), end: d('2026-02-28') }, { start: d('2026-03-01'), end: d('2026-06-01') })).toBe(false);
    expect(rangesOverlap({ start: null, end: null }, { start: d('2026-03-01'), end: d('2026-06-01') })).toBe(false);
    const err = (() => {
      try {
        assertNoOverlap({ start: d('2026-02-01'), end: d('2026-04-01') }, [{ id: 'c1', startDate: d('2026-03-01'), endDate: d('2026-06-01') }]);
      } catch (e: any) {
        return e.getResponse();
      }
    })();
    expect(err).toMatchObject({ code: 'CYCLE_OVERLAPS', details: { cycleIds: ['c1'] } });
  });

  it('copies: zafras by position (same count), hectares of a lot and the scale', () => {
    expect([...zafraMap(['a', 'b'], ['x', 'y']).entries()]).toEqual([['', ''], ['a', 'x'], ['b', 'y']]);
    expect(codeOf(() => zafraMap(['a'], []))).toBe('VALIDATION_ERROR');
    expect(lotHectares({ declaredHectares: 30, hectares: 31.2 })).toBe(30);
    expect(lotHectares({ declaredHectares: null, hectares: 31.2 })).toBe(31.2);
    expect(scaleOf(40, 20)).toBe(0.5);
    expect(scaleOf(0, 20)).toBe(1);
  });
});

describe('reservation of a scheduled labor (KAN-76 phase 2)', () => {
  const s = (over: Record<string, unknown> = {}) => ({ inputId: 'in-1', depositId: 'dep-1', location: null, lotNumber: null, totalQuantity: 10, ...over });

  it('orderItemsOf: one line per input + deposit + location + lot; repeated add up; no deposit or no quantity, nothing', () => {
    expect(
      orderItemsOf([s(), s({ totalQuantity: 2.5 }), s({ location: 'A' }), s({ depositId: null }), s({ totalQuantity: 0 }), s({ inputId: 'in-2', lotNumber: 'L1' })]),
    ).toEqual([
      { inputId: 'in-1', depositId: 'dep-1', location: '', nroLot: '', originalAmount: 12.5 },
      { inputId: 'in-1', depositId: 'dep-1', location: 'A', nroLot: '', originalAmount: 10 },
      { inputId: 'in-2', depositId: 'dep-1', location: '', nroLot: 'L1', originalAmount: 10 },
    ]);
  });

  it('sameOrder: header (campaign, zafra, contractor) and the lines as a set with their amounts', () => {
    const items = orderItemsOf([s(), s({ inputId: 'in-2' })]);
    const header = { campaignId: 'c1', zafra: null, contractorId: 'se-1' };
    const order = { ...header, zafra: '', items: [...items].reverse().map((i) => ({ ...i, originalAmount: new Prisma.Decimal(i.originalAmount) })) };
    expect(sameOrder(order, header, items)).toBe(true);
    expect(sameOrder({ ...order, contractorId: 'se-2' }, header, items)).toBe(false);
    expect(sameOrder({ ...order, zafra: '2026' }, header, items)).toBe(false);
    expect(sameOrder(order, header, items.slice(1))).toBe(false);
    expect(sameOrder(order, header, [{ ...items[0], originalAmount: 11 }, items[1]])).toBe(false);
  });

  it('assertOrderUntouched: an order with withdrawals is 409', () => {
    expect(codeOf(() => assertOrderUntouched({ orderNumber: 3, items: [{ withdrawnAmount: 0 }] }))).toBe('no error');
    expect(codeOf(() => assertOrderUntouched({ orderNumber: 3, items: [{ withdrawnAmount: 0 }, { withdrawnAmount: 0.5 }] }))).toBe('ACTIVITY_ORDER_STARTED');
  });

  it('pickCycle: the one whose dates hold the date (open ends hold), else the first', () => {
    const d = (v: string) => new Date(v);
    const cycles = [
      { id: 'a', startDate: d('2025-01-01'), endDate: d('2025-03-01') },
      { id: 'b', startDate: d('2026-01-01'), endDate: null },
    ];
    expect(pickCycle(cycles, d('2026-05-01'))?.id).toBe('b');
    expect(pickCycle(cycles, d('2024-05-01'))?.id).toBe('a');
    expect(pickCycle(cycles, null)?.id).toBe('a');
    expect(pickCycle([], d('2026-05-01'))).toBeNull();
  });
});
