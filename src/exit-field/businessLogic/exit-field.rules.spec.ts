import { exitWeights, exitZafra } from './exit-field.rules';

const codeOf = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (e) {
    return (e as { getResponse(): { code: string } }).getResponse().code;
  }
};

describe('exitWeights', () => {
  it('net = gross − tare and kgNet discounts the total shrink from the net', () => {
    const w = exitWeights({
      grossWeight: 30000,
      tareWeight: 12000,
      humidityPercentage: 2.5,
      mermaPercentage: 0.5,
      volatilePercentage: 0.25,
      otherPercentage: 0.25,
    });
    expect(w.netWeight.toNumber()).toBe(18000);
    expect(w.totalMerma.toNumber()).toBe(3.5);
    expect(w.kgNet.toNumber()).toBe(17370);
  });

  it('without tare nor percentages the whole gross is net', () => {
    const w = exitWeights({ grossWeight: 1000.12345 });
    expect(w.grossWeight.toNumber()).toBe(1000.1235);
    expect(w.tareWeight.toNumber()).toBe(0);
    expect(w.kgNet.toNumber()).toBe(1000.1235);
  });

  it('the total shrink stops at 100 %', () => {
    const w = exitWeights({ grossWeight: 100, humidityPercentage: 80, mermaPercentage: 40 });
    expect(w.totalMerma.toNumber()).toBe(100);
    expect(w.kgNet.toNumber()).toBe(0);
  });

  it('a tare above the gross, or a net of 0, is INVALID_WEIGHT', () => {
    expect(codeOf(() => exitWeights({ grossWeight: 100, tareWeight: 101 }))).toBe('INVALID_WEIGHT');
    expect(codeOf(() => exitWeights({ grossWeight: 100, tareWeight: 100 }))).toBe('INVALID_WEIGHT');
    expect(codeOf(() => exitWeights({ grossWeight: 0 }))).toBe('INVALID_WEIGHT');
  });
});

describe('exitZafra', () => {
  it('a campaign with zafras requires one of them', () => {
    expect(exitZafra(['2025', '2026'], ' 2026 ')).toBe('2026');
    expect(codeOf(() => exitZafra(['2025'], ''))).toBe('ZAFRA_REQUIRED');
    expect(codeOf(() => exitZafra(['2025'], null))).toBe('ZAFRA_REQUIRED');
    expect(codeOf(() => exitZafra(['2025'], '2024'))).toBe('INVALID_REFERENCE');
  });

  it('a campaign without zafras takes none', () => {
    expect(exitZafra([], undefined)).toBe('');
    expect(exitZafra(['', ' '], '')).toBe('');
    expect(codeOf(() => exitZafra([], '2025'))).toBe('INVALID_REFERENCE');
  });
});
