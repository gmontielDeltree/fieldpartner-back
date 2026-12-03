import { LicenceStatus, UserRole, UserState } from '@prisma/client';
import {
  accountCategory,
  accountStatus,
  accountUsage,
  licenceLabel,
  pickUsers,
  planAccount,
  planLicence,
  planLicenceType,
  planUser,
  userCandidate,
  userRole,
  userState,
} from './couchdb-accounts.mapping';

const countries = new Map([
  ['AR', { code: 'AR', currency: 'ARS', language: 'es' }],
  ['BR', { code: 'BR', currency: 'BRL', language: 'pt' }],
]);
const today = new Date('2026-12-03T00:00:00Z');

describe('CouchDB import: accounts, licences and users', () => {
  it('account status in the three legacy spellings; unknown → PENDING', () => {
    expect(accountStatus('Activa').status).toBe('ACTIVE');
    expect(accountStatus('active').status).toBe('ACTIVE');
    expect(accountStatus('Suspendida').status).toBe('SUSPENDED');
    expect(accountStatus('Cancelada').status).toBe('CANCELLED');
    expect(accountStatus('Inact').status).toBe('INACTIVE');
    expect(accountStatus('???')).toEqual({ status: 'PENDING', known: false });
  });

  it('category: the letter, or the long label of the backoffice form → B (reported)', () => {
    expect(accountCategory('a')).toEqual({ category: 'A', known: true });
    expect(accountCategory('Productores Agropecuarios - Empresas')).toEqual({ category: 'B', known: false });
  });

  it('licence label out of the Spanish licence type', () => {
    expect(licenceLabel('Licencia')).toBe('L');
    expect(licenceLabel('Campo')).toBe('C');
    expect(licenceLabel('Hectarea')).toBe('H');
    expect(licenceLabel('')).toBeNull();
  });

  describe('planAccount', () => {
    it('keeps the CouchDB accountId as the id', () => {
      const plan = planAccount({ _id: 'x', accountId: 'acc-1', denomination: 'La Pampa SA', country: 'AR', currency: 'ARS', category: 'A', status: 'Activa' }, countries);
      expect(plan).toMatchObject({ id: 'acc-1', data: { denomination: 'La Pampa SA', currency: 'ARS', status: 'ACTIVE', category: 'A' }, warnings: [] });
    });
    it('falls back to the country currency and reports it', () => {
      const plan = planAccount({ _id: 'x', accountId: 'a', country: 'BR', currency: 'R$S', status: 'Activa', category: 'A' }, countries);
      expect('data' in plan && plan.data.currency).toBe('BRL');
      expect('warnings' in plan && plan.warnings.join()).toContain('moneda');
    });
    it('skips a document without accountId', () => {
      expect(planAccount({ _id: 'x' }, countries)).toEqual({ skip: expect.stringContaining('sin accountId') });
    });
  });

  describe('planLicence', () => {
    const account = { _id: 'a', accountId: 'acc', status: 'Activa', licenceType: 'Licencia', startDateLicence: '2026-01-01', endDateLicence: '2027-01-01', amountLicencesAllowed: 3, country: 'ar' };
    it('ACTIVE while in force, seats from the catalog', () => {
      const l = planLicence(account, undefined, { _id: 'l', allowedUsersCount: '5' }, 2, today);
      expect(l).toMatchObject({ status: LicenceStatus.ACTIVE, activeUsersAllowed: 5, amountLicencesAllowed: 3, countryCode: 'AR' });
      expect(l.startDate.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    });
    it('EXPIRED when the end date passed; SUSPENDED / INACTIVE follow the account', () => {
      expect(planLicence({ ...account, endDateLicence: '2026-06-30' }, undefined, undefined, 0, today).status).toBe(LicenceStatus.EXPIRED);
      expect(planLicence({ ...account, status: 'Suspendida' }, undefined, undefined, 0, today).status).toBe(LicenceStatus.SUSPENDED);
      expect(planLicence({ ...account, status: 'Inactiva' }, undefined, undefined, 0, today).status).toBe(LicenceStatus.INACTIVE);
    });
    it('the licences-use doc of the account wins over the account dates', () => {
      const usage = { _id: 'u', accountId: 'acc', licenceId: 'acc', startDateLicence: '2025-05-05', endDateLicence: '2028-05-05', status: 'Activa' };
      expect(planLicence(account, usage, undefined, 0, today).endDate.toISOString()).toBe('2028-05-05T00:00:00.000Z');
    });
    it('raises the seats to the users already active (nobody is locked out) and reports it', () => {
      const l = planLicence(account, undefined, { _id: 'l', allowedUsersCount: 1 }, 4, today);
      expect(l.activeUsersAllowed).toBe(4);
      expect(l.warnings.join()).toContain('se sube a 4');
    });
    it('without dates: starts today and is reported', () => {
      const l = planLicence({ _id: 'a', status: 'Activa' }, undefined, undefined, 0, today);
      expect(l.startDate).toEqual(today);
      expect(l.warnings.join()).toContain('sin fechas');
    });
    it('accountUsage ignores the A097 seat docs', () => {
      const seat = { _id: 's', accountId: 'acc', licenceId: 'accL00050001', assignedAdminId: 'cog' };
      const own = { _id: 'o', accountId: 'acc', licenceId: 'acc' };
      expect(accountUsage([seat, own], 'acc')).toBe(own);
      expect(accountUsage([seat], 'acc')).toBeUndefined();
    });
  });

  describe('users', () => {
    it('roles: isInternal → GENERAL_ADMIN, ADM or isAdmin → ADMIN, licence-admin-users → ADMIN', () => {
      expect(userRole({ _id: 'u', isInternal: true, rol: 'USER' }, 'licence-users')).toBe(UserRole.GENERAL_ADMIN);
      expect(userRole({ _id: 'u', rol: 'ADM', isAdmin: false }, 'licence-users')).toBe(UserRole.ADMIN);
      expect(userRole({ _id: 'u', rol: 'USER', isAdmin: true }, 'licence-users')).toBe(UserRole.ADMIN);
      expect(userRole({ _id: 'u', rol: 'USER' }, 'licence-users')).toBe(UserRole.USER);
      expect(userRole({ _id: 'u' }, 'licence-admin-users')).toBe(UserRole.ADMIN);
    });

    it('states: Inactive (unconfirmed email) → PENDING; unknown → PENDING reported', () => {
      expect(userState('Active').state).toBe(UserState.ACTIVE);
      expect(userState('Inactive').state).toBe(UserState.PENDING);
      expect(userState('Suspended').state).toBe(UserState.SUSPENDED);
      expect(userState('Cancelled').state).toBe(UserState.CANCELLED);
      expect(userState('raro')).toEqual({ state: UserState.PENDING, known: false });
    });

    it('a person associated to two accounts is imported once: active admin first, the other reported', () => {
      const inA = userCandidate({ _id: '1', accountId: 'A', cognitoId: 'c1', email: 'Juan@X.com', rol: 'USER', state: 'Inactive' }, 'licence-users');
      const inB = userCandidate({ _id: '2', accountId: 'B', cognitoId: 'c1', email: 'juan@x.com', rol: 'ADM', state: 'Active' }, 'licence-users');
      const { chosen, dropped } = pickUsers([inA, inB]);
      expect(chosen.map((c) => c.accountId)).toEqual(['B']);
      expect(dropped).toHaveLength(1);
      expect(dropped[0].why).toContain('cuenta B');
    });

    it('drops users without cognitoId and repeated emails with another cognitoId', () => {
      const { chosen, dropped } = pickUsers([
        userCandidate({ _id: '1', accountId: 'A', email: 'a@x.com' }, 'licence-users'),
        userCandidate({ _id: '2', accountId: 'A', cognitoId: 'c2', email: 'b@x.com', state: 'Active' }, 'licence-users'),
        userCandidate({ _id: '3', accountId: 'A', cognitoId: 'c3', email: 'B@x.com' }, 'licence-users'),
      ]);
      expect(chosen.map((c) => c.cognitoId)).toEqual(['c2']);
      expect(dropped.map((d) => d.why)).toEqual([expect.stringContaining('sin cognitoId'), expect.stringContaining('email repetido')]);
    });

    it('planUser: lower-cased email, language fixed when it holds a country code', () => {
      const c = userCandidate({ _id: '1', accountId: 'A', cognitoId: 'c', email: 'Ana@X.com', username: 'ana', language: 'AR', state: 'Active' }, 'licence-admin-users');
      const u = planUser(c, countries.get('AR'), 'ARS');
      expect(u.data).toMatchObject({ email: 'ana@x.com', language: 'es', role: 'ADMIN', isAdmin: true, currency: 'ARS', state: 'ACTIVE' });
      expect(u.warnings.join()).toContain('minúsculas');
    });
  });

  it('licence types catalog: label from the type, numbers saved as text', () => {
    expect(planLicenceType({ _id: 'x', id: 'PRO-1', licenceType: 'Hectarea', maximumUnitAllowed: '500', description: 'Pro' })).toMatchObject({
      legacyId: 'PRO-1',
      data: { label: 'H', maximumUnitAllowed: 500, description: 'Pro' },
    });
    expect(planLicenceType({ _id: 'x', licenceType: 'otra' })).toEqual({ skip: expect.any(String) });
  });
});
