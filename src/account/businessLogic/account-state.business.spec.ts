import { NotFoundException } from '@nestjs/common';
import { AccountStatus, LicenceStatus, UserState } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BusinessException } from '../../common/exceptions/business.exception';
import { UpdateAccountDto } from '../dto/update-account.dto';
import { UpdateLicenceDto } from '../dto/update-licence.dto';
import { ACCOUNT_TRANSITIONS, assertLicenceAmount } from './account-state.rules';
import { AccountBusiness } from './account.business';

const DAY = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

const detailRow = (over: Record<string, unknown> = {}) => ({
  id: 'acc-1', category: 'A', denomination: 'Acme', countryCode: 'AR', currency: 'USD', status: 'ACTIVE',
  licenceNumber: null, isLicenceMultipleCountry: false, maxHectares: 0, maxFields: 0, countFields: 0,
  countLicences: 1, countHectares: 0, createdAt: new Date(), updatedAt: new Date(), companies: [], licences: [],
  ...over,
});

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e) => (e instanceof BusinessException ? { status: e.getStatus(), ...(e.getResponse() as object) } : e),
  );

/** Account and licence states (decided 03-12-2026). Prisma is mocked; Cognito is not involved. */
describe('AccountBusiness — account status and licence', () => {
  let tx: any;
  let business: AccountBusiness;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn(),
      account: {
        findUnique: jest.fn(async ({ select }) => (select.status && !select.licences ? { status: AccountStatus.ACTIVE } : detailRow())),
        update: jest.fn(async ({ data }) => detailRow(data)),
      },
      licence: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'lic-1', status: LicenceStatus.ACTIVE, startDate: new Date('2026-01-01'), createdAt: new Date('2026-01-01') },
        ]),
        update: jest.fn().mockResolvedValue({ id: 'lic-1' }),
      },
      user: { count: jest.fn().mockResolvedValue(2) },
      licenceSeat: { aggregate: jest.fn().mockResolvedValue({ _max: { seatNumber: null } }) },
      licenceAssignment: { aggregate: jest.fn().mockResolvedValue({ _max: { seatNumber: null } }) },
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new AccountBusiness(prisma as any, {} as any);
  });

  describe('account status (PATCH /accounts/:id)', () => {
    const from = (status: AccountStatus) =>
      tx.account.findUnique.mockImplementation(async ({ select }: any) => (select.licences ? detailRow() : { status }));

    const allowed: [AccountStatus, AccountStatus][] = (Object.keys(ACCOUNT_TRANSITIONS) as AccountStatus[]).flatMap((f) =>
      ACCOUNT_TRANSITIONS[f].map((t) => [f, t] as [AccountStatus, AccountStatus]),
    );
    it.each(allowed)('%s → %s is allowed (row locked, written)', async (f, t) => {
      from(f);
      await business.update('acc-1', { status: t });
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(tx.account.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'acc-1' }, data: { status: t } }));
    });

    it.each([
      [AccountStatus.CANCELLED, AccountStatus.ACTIVE],
      [AccountStatus.ACTIVE, AccountStatus.PENDING],
      [AccountStatus.SUSPENDED, AccountStatus.INACTIVE],
      [AccountStatus.PENDING, AccountStatus.SUSPENDED],
    ])('%s → %s is 409 INVALID_ACCOUNT_STATE_TRANSITION with from, to and allowed', async (f, t) => {
      from(f);
      expect(await errorOf(business.update('acc-1', { status: t }))).toEqual(
        expect.objectContaining({
          status: 409,
          code: 'INVALID_ACCOUNT_STATE_TRANSITION',
          details: { from: f, to: t, allowed: ACCOUNT_TRANSITIONS[f] },
        }),
      );
      expect(tx.account.update).not.toHaveBeenCalled();
    });

    it('the same status again (repeat) is allowed, CANCELLED included; other fields still change', async () => {
      from(AccountStatus.CANCELLED);
      await business.update('acc-1', { status: AccountStatus.CANCELLED, maxFields: 3 });
      expect(tx.account.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CANCELLED', maxFields: 3 } }));
    });

    it('a missing account is 404', async () => {
      tx.account.findUnique.mockResolvedValue(null);
      await expect(business.update('acc-x', { status: AccountStatus.ACTIVE })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('the body only takes a known status', async () => {
      const errors = await validate(plainToInstance(UpdateAccountDto, { status: 'BLOCKED' }));
      expect(errors.map((e) => e.property)).toEqual(['status']);
    });
  });

  describe('licence (PATCH /accounts/:id/licence)', () => {
    it('renews / extends: endDate after today, account and licence locked, answers the account detail', async () => {
      const result = await business.updateLicence('acc-1', { endDate: iso(365) });
      expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(tx.licence.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'lic-1' }, data: { endDate: new Date(iso(365)) } }));
      expect(result.id).toBe('acc-1');
    });

    it('an expired licence (status ACTIVE, end date past) becomes usable again with a new end date', async () => {
      await business.updateLicence('acc-1', { endDate: iso(30) });
      expect(tx.licence.update.mock.calls[0][0].data).toEqual({ endDate: new Date(iso(30)) });
    });

    it.each([
      ['yesterday', -2],
      ['far in the past', -400],
    ])('an end date %s is 400 LICENCE_END_DATE_INVALID', async (_, days) => {
      expect(await errorOf(business.updateLicence('acc-1', { endDate: iso(days) }))).toEqual(
        expect.objectContaining({ status: 400, code: 'LICENCE_END_DATE_INVALID' }),
      );
      expect(tx.licence.update).not.toHaveBeenCalled();
    });

    it('today still counts (the end date is a whole day)', async () => {
      await business.updateLicence('acc-1', { endDate: iso(0) });
      expect(tx.licence.update).toHaveBeenCalled();
    });

    it('seats: not below the ACTIVE users (409 LICENCE_SEATS_IN_USE); equal is fine', async () => {
      expect(await errorOf(business.updateLicence('acc-1', { activeUsersAllowed: 1 }))).toEqual(
        expect.objectContaining({ status: 409, code: 'LICENCE_SEATS_IN_USE', details: { inUse: 2, requested: 1 } }),
      );
      expect(tx.user.count).toHaveBeenCalledWith({ where: { licenceId: 'lic-1', state: UserState.ACTIVE } });
      await business.updateLicence('acc-1', { activeUsersAllowed: 2 });
      expect(tx.licence.update).toHaveBeenCalledTimes(1);
    });

    it.each([
      [LicenceStatus.ACTIVE, LicenceStatus.SUSPENDED],
      [LicenceStatus.SUSPENDED, LicenceStatus.ACTIVE],
      [LicenceStatus.ACTIVE, LicenceStatus.INACTIVE],
      [LicenceStatus.INACTIVE, LicenceStatus.ACTIVE],
      [LicenceStatus.SUSPENDED, LicenceStatus.SUSPENDED],
    ])('status %s → %s is allowed', async (f, t) => {
      tx.licence.findMany.mockResolvedValue([{ id: 'lic-1', status: f, startDate: new Date('2026-01-01'), createdAt: new Date() }]);
      await business.updateLicence('acc-1', { status: t as any });
      expect(tx.licence.update.mock.calls[0][0].data).toEqual({ status: t });
    });

    it.each([
      [LicenceStatus.SUSPENDED, LicenceStatus.INACTIVE],
      [LicenceStatus.INACTIVE, LicenceStatus.SUSPENDED],
    ])('status %s → %s is 409 INVALID_LICENCE_STATE_TRANSITION', async (f, t) => {
      tx.licence.findMany.mockResolvedValue([{ id: 'lic-1', status: f, startDate: new Date('2026-01-01'), createdAt: new Date() }]);
      expect(await errorOf(business.updateLicence('acc-1', { status: t as any }))).toEqual(
        expect.objectContaining({ status: 409, code: 'INVALID_LICENCE_STATE_TRANSITION', details: expect.objectContaining({ from: f, to: t }) }),
      );
      expect(tx.licence.update).not.toHaveBeenCalled();
    });

    it('without licenceId: the ACTIVE licence, else the most recent; with licenceId only that one; none → 404', async () => {
      tx.licence.findMany.mockResolvedValue([
        { id: 'lic-new', status: LicenceStatus.SUSPENDED, startDate: new Date('2026-01-01'), createdAt: new Date('2026-06-01') },
        { id: 'lic-old', status: LicenceStatus.ACTIVE, startDate: new Date('2026-01-01'), createdAt: new Date('2026-01-01') },
      ]);
      await business.updateLicence('acc-1', { endDate: iso(10) });
      expect(tx.licence.update.mock.calls[0][0].where).toEqual({ id: 'lic-old' });

      await business.updateLicence('acc-1', { licenceId: 'lic-old', endDate: iso(10) });
      expect(tx.licence.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { accountId: 'acc-1', id: 'lic-old' } }));

      tx.licence.findMany.mockResolvedValue([]);
      await expect(business.updateLicence('acc-1', { licenceId: 'lic-of-other-account' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('a CANCELLED account is a 409 ACCOUNT_CANCELLED and its licence is not touched', async () => {
      tx.account.findUnique.mockImplementation(async ({ select }: any) =>
        select.licences ? detailRow() : { status: AccountStatus.CANCELLED },
      );
      for (const dto of [{ endDate: iso(30) }, { status: LicenceStatus.ACTIVE as any }, { amountLicencesAllowed: 10 }]) {
        expect(await errorOf(business.updateLicence('acc-1', dto))).toEqual(
          expect.objectContaining({ status: 409, code: 'ACCOUNT_CANCELLED' }),
        );
      }
      expect(tx.licence.findMany).not.toHaveBeenCalled();
      expect(tx.licence.update).not.toHaveBeenCalled();
    });

    it.each([AccountStatus.PENDING, AccountStatus.INACTIVE, AccountStatus.SUSPENDED])(
      'a %s account can still renew its licence',
      async (status) => {
        tx.account.findUnique.mockImplementation(async ({ select }: any) => (select.licences ? detailRow() : { status }));
        await business.updateLicence('acc-1', { endDate: iso(30) });
        expect(tx.licence.update).toHaveBeenCalled();
      },
    );

    it('licenciador seats (amountLicencesAllowed) can change after the account is created', async () => {
      await business.updateLicence('acc-1', { amountLicencesAllowed: 25 });
      expect(tx.licence.update.mock.calls[0][0].data).toEqual({ amountLicencesAllowed: 25 });
    });

    it('licenciador seats: not below the highest ASSIGNED seat of the licence (409); down to it is fine', async () => {
      tx.licenceSeat.aggregate.mockResolvedValue({ _max: { seatNumber: 5 } });
      expect(await errorOf(business.updateLicence('acc-1', { amountLicencesAllowed: 3 }))).toEqual(
        expect.objectContaining({ status: 409, code: 'LICENCE_SEATS_IN_USE', details: { highestAssignedSeat: 5, requested: 3 } }),
      );
      expect(tx.licenceSeat.aggregate).toHaveBeenCalledWith({
        where: { licenceId: 'lic-1', status: 'ASSIGNED' },
        _max: { seatNumber: true },
      });
      expect(tx.licence.update).not.toHaveBeenCalled();
      await business.updateLicence('acc-1', { amountLicencesAllowed: 5 });
      expect(tx.licence.update).toHaveBeenCalledTimes(1);
    });

    it('licenciador seats: not below the highest seat ASSIGNED to a producer either (licence_assignments, KAN-60)', async () => {
      tx.licenceAssignment.aggregate.mockResolvedValue({ _max: { seatNumber: 7 } });
      tx.licenceSeat.aggregate.mockResolvedValue({ _max: { seatNumber: 2 } });
      expect(await errorOf(business.updateLicence('acc-1', { amountLicencesAllowed: 6 }))).toEqual(
        expect.objectContaining({ status: 409, code: 'LICENCE_SEATS_IN_USE', details: { highestAssignedSeat: 7, requested: 6 } }),
      );
      expect(tx.licenceAssignment.aggregate).toHaveBeenCalledWith({
        where: { licensorAccountId: 'acc-1', status: 'ASSIGNED' },
        _max: { seatNumber: true },
      });
      expect(tx.licence.update).not.toHaveBeenCalled();
      await business.updateLicence('acc-1', { amountLicencesAllowed: 7 });
      expect(tx.licence.update).toHaveBeenCalledTimes(1);
    });

    it('licenciador seats: never below the highest assigned seat (409 LICENCE_SEATS_IN_USE)', () => {
      expect(() => assertLicenceAmount(4, 4)).not.toThrow();
      expect(() => assertLicenceAmount(0, 0)).not.toThrow();
      const error = (() => {
        try {
          assertLicenceAmount(3, 5);
        } catch (e) {
          return e as BusinessException;
        }
      })();
      expect(error?.getStatus()).toBe(409);
      expect(error?.getResponse()).toEqual(
        expect.objectContaining({ code: 'LICENCE_SEATS_IN_USE', details: { highestAssignedSeat: 5, requested: 3 } }),
      );
    });

    it('the body never writes EXPIRED (computed by date) nor unknown fields', async () => {
      const errors = await validate(plainToInstance(UpdateLicenceDto, { status: 'EXPIRED', activeUsersAllowed: 0 }));
      expect(errors.map((e) => e.property).sort()).toEqual(['activeUsersAllowed', 'status']);
    });
  });
});
