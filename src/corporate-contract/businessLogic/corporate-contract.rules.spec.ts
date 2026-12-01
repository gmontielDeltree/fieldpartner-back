import { BusinessErrorCode } from '../../common/exceptions/business.exception';
import { assertParticipations } from './corporate-contract.rules';

const codeOf = (fn: () => void) => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe('assertParticipations (KAN-73)', () => {
  it('accepts up to 100 % in total, decimals included', () => {
    expect(() =>
      assertParticipations([
        { companyId: 'a', participationPercentage: 33.3333 },
        { companyId: 'b', participationPercentage: 33.3333 },
        { companyId: 'c', participationPercentage: 33.3334 },
      ]),
    ).not.toThrow();
    expect(() => assertParticipations([{ companyId: 'a', participationPercentage: 40 }])).not.toThrow();
    expect(() => assertParticipations([])).not.toThrow();
  });

  it('rejects more than 100 %', () => {
    expect(
      codeOf(() =>
        assertParticipations([
          { companyId: 'a', participationPercentage: 60 },
          { companyId: 'b', participationPercentage: 40.0001 },
        ]),
      ),
    ).toBe(BusinessErrorCode.PARTICIPATION_EXCEEDED);
  });

  it('rejects a repeated company and a 0 % line', () => {
    expect(
      codeOf(() =>
        assertParticipations([
          { companyId: 'a', participationPercentage: 10 },
          { companyId: 'a', participationPercentage: 10 },
        ]),
      ),
    ).toBe(BusinessErrorCode.VALIDATION_ERROR);
    expect(codeOf(() => assertParticipations([{ companyId: 'a', participationPercentage: 0 }]))).toBe(
      BusinessErrorCode.VALIDATION_ERROR,
    );
  });
});
