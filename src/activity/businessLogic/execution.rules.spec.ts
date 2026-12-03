import { ActivityStatus, ActivityType, Prisma } from '@prisma/client';
import { assertExecutable, assertHarvestData, assertSuppliesWithDeposit, harvestKg, stockAmounts } from './execution.rules';

const D = (n: number) => new Prisma.Decimal(n);
const codeOf = (fn: () => void) => {
  try {
    fn();
    return 'no error';
  } catch (e) {
    return (e as { getResponse: () => { code: string } }).getResponse().code;
  }
};

describe('execution rules (KAN-76 phase 3)', () => {
  it('only a SCHEDULED labor is executed', () => {
    expect(codeOf(() => assertExecutable({ status: ActivityStatus.SCHEDULED }))).toBe('no error');
    expect(codeOf(() => assertExecutable({ status: ActivityStatus.EXECUTED }))).toBe('ACTIVITY_EXECUTED');
    expect(codeOf(() => assertExecutable({ status: ActivityStatus.PLANNED }))).toBe('ACTIVITY_NOT_SCHEDULED');
  });

  it('every supply used comes out of a deposit', () => {
    expect(codeOf(() => assertSuppliesWithDeposit([{ inputId: 'in-1', depositId: 'dep-1' }]))).toBe('no error');
    expect(codeOf(() => assertSuppliesWithDeposit([{ inputId: 'in-1', depositId: ' ' }, { inputId: 'in-2', depositId: null }]))).toBe(
      'SUPPLY_WITHOUT_DEPOSIT',
    );
  });

  it('a harvest needs crop, hectares, yield and deposit; other labors nothing', () => {
    const harvest = { type: ActivityType.HARVEST, cropId: 'crop-soy', hectares: 40, harvestYield: 3.5, harvestDepositId: 'dep-1' };
    expect(codeOf(() => assertHarvestData(harvest))).toBe('no error');
    for (const missing of [{ cropId: null }, { hectares: null }, { harvestYield: 0 }, { harvestDepositId: '' }]) {
      expect(codeOf(() => assertHarvestData({ ...harvest, ...missing }))).toBe('HARVEST_DATA_REQUIRED');
    }
    expect(codeOf(() => assertHarvestData({ ...harvest, type: ActivityType.APPLICATION, harvestYield: null }))).toBe('no error');
  });

  it('harvest kg = yield (Tn/ha) × ha × 1000', () => {
    expect(harvestKg(3.5, 40).toNumber()).toBe(140000);
    expect(harvestKg(2.12345, 1).toNumber()).toBe(2123.45);
  });

  it('what each line takes out: its total minus what the order already withdrew from the same place', () => {
    const lines = [
      { inputId: 'in-1', depositId: 'dep-1', location: 'A', lotNumber: null, totalQuantity: 80 },
      { inputId: 'in-1', depositId: 'dep-1', location: 'A', lotNumber: null, totalQuantity: 30 },
      { inputId: 'in-2', depositId: 'dep-1', location: null, lotNumber: null, totalQuantity: 10 },
      { inputId: 'in-3', depositId: 'dep-2', location: null, lotNumber: 'L1', totalQuantity: 5 },
    ];
    const withdrawn = [
      { inputId: 'in-1', depositId: 'dep-1', location: 'A', nroLot: '', withdrawnAmount: D(100) },
      { inputId: 'in-2', depositId: 'dep-1', location: '', nroLot: '', withdrawnAmount: D(0) },
      // Another lot number: another place, it does not count.
      { inputId: 'in-3', depositId: 'dep-2', location: '', nroLot: 'L2', withdrawnAmount: D(5) },
    ];
    // in-1: 100 withdrawn covers the first line (80) and 20 of the second (30 → 10 left).
    expect(stockAmounts(lines, withdrawn).map((d) => d.toNumber())).toEqual([0, 10, 10, 5]);
    // Without an order everything is taken out.
    expect(stockAmounts(lines, []).map((d) => d.toNumber())).toEqual([80, 30, 10, 5]);
    // A withdrawal larger than what was used leaves nothing to take (never a negative amount).
    expect(stockAmounts([lines[2]], [{ ...withdrawn[1], withdrawnAmount: D(25) }]).map((d) => d.toNumber())).toEqual([0]);
  });
});
