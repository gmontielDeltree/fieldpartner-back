import { currentLicence, isLicenceInForce, seatCode, seatCount, textOrNull } from './licence-seat.rules';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 3, 12);

const licence = (over: Record<string, any> = {}): any => ({
  id: 'lic-1',
  status: 'ACTIVE',
  startDate: new Date(NOW - 10 * DAY),
  endDate: new Date(NOW + 10 * DAY),
  activeUsersAllowed: 5,
  amountLicencesAllowed: 12,
  createdAt: new Date(NOW - 10 * DAY),
  licenceType: { id: 'lt', label: ' cooperativa', description: null },
  ...over,
});

describe('licence-seat rules', () => {
  it('currentLicence: the ACTIVE one, else the most recent, else null', () => {
    const old = licence({ id: 'old', status: 'EXPIRED', createdAt: new Date(NOW - 99 * DAY) });
    const recent = licence({ id: 'recent', status: 'SUSPENDED', createdAt: new Date(NOW - DAY) });
    expect(currentLicence([old, licence({ id: 'act' }), recent])?.id).toBe('act');
    expect(currentLicence([old, recent])?.id).toBe('recent');
    expect(currentLicence([])).toBeNull();
  });

  it('isLicenceInForce: ACTIVE, started, and the end date counts as a whole day', () => {
    expect(isLicenceInForce(licence(), NOW)).toBe(true);
    const endsToday = licence({ endDate: new Date(NOW - 12 * 60 * 60 * 1000) });
    expect(isLicenceInForce(endsToday, NOW)).toBe(true);
    expect(isLicenceInForce(licence({ endDate: new Date(NOW - DAY - 1) }), NOW)).toBe(false);
    expect(isLicenceInForce(licence({ startDate: new Date(NOW + DAY) }), NOW)).toBe(false);
    for (const status of ['INACTIVE', 'EXPIRED', 'SUSPENDED']) {
      expect(isLicenceInForce(licence({ status }), NOW)).toBe(false);
    }
  });

  it('seatCode keeps the legacy format (account + type letter + seats + number)', () => {
    expect(seatCode('acc9', licence(), 7)).toBe('acc9C00120007');
  });

  it('seatCount treats null and negatives as 0', () => {
    expect(seatCount(licence({ amountLicencesAllowed: null }))).toBe(0);
    expect(seatCount(licence({ amountLicencesAllowed: -2 }))).toBe(0);
  });

  it('textOrNull trims and turns blanks into null', () => {
    expect(textOrNull('  a ')).toBe('a');
    expect(textOrNull('   ')).toBeNull();
    expect(textOrNull(undefined)).toBeNull();
  });
});
