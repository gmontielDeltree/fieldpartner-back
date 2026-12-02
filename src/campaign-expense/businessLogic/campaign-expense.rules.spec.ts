import { CampaignState } from '@prisma/client';
import {
  assertCampaignOpen,
  conceptTotal,
  expenseZafra,
  harvestTotal,
  inputTotal,
  machineryTotal,
  serviceTotal,
} from './campaign-expense.rules';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e: any) {
    return e.getResponse?.().code ?? e.constructor.name;
  }
};

describe('campaign expense rules (KAN-73)', () => {
  it('line totals use the screen formulas; without a unit value the typed total stays', () => {
    expect(inputTotal({ quantityPerHa: 2.5, hectares: 40, unitValue: 10 }).toNumber()).toBe(1000);
    expect(inputTotal({ quantityPerHa: 2.5, hectares: 40, totalValue: 77 }).toNumber()).toBe(77);
    // services: the units are the service's total, not per ha
    expect(serviceTotal({ units: 40, unitValue: 12.5 }).toNumber()).toBe(500);
    expect(harvestTotal({ yieldQuantity: 120, unitValue: 250 }).toNumber()).toBe(30000);
    expect(harvestTotal({}).toNumber()).toBe(0);
    expect(conceptTotal({ quantity: 3, unitValue: 0.33333 }).toNumber()).toBe(1);
    expect(machineryTotal({ concepts: [{ quantity: 10, unitValue: 5 }, { quantity: 2, unitValue: 100 }] }).toNumber()).toBe(250);
    expect(machineryTotal({}).toNumber()).toBe(0);
  });

  it('a closed campaign is CAMPAIGN_CLOSED; zafra optional but of the campaign', () => {
    expect(codeOf(() => assertCampaignOpen({ name: 'X', state: CampaignState.ACTIVE }))).toBe('no error');
    expect(codeOf(() => assertCampaignOpen({ name: 'X', state: CampaignState.CLOSED }))).toBe('CAMPAIGN_CLOSED');
    expect(expenseZafra(['2026'], ' 2026 ')).toBe('2026');
    expect(expenseZafra([], null)).toBe('');
    expect(codeOf(() => expenseZafra(['2026'], '2027'))).toBe('INVALID_REFERENCE');
  });
});
