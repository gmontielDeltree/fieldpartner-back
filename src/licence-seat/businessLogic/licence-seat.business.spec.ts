import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BusinessException } from '../../common/exceptions/business.exception';
import { LicenceSeatBusiness } from './licence-seat.business';

const DAY = 24 * 60 * 60 * 1000;

/** Cat C account with a 3-seat licence in force. */
const seatAccount = (licence: Record<string, unknown> = {}) => ({
  id: 'acc-1',
  denomination: 'Cooperativa',
  countryCode: 'AR',
  category: 'C',
  status: 'ACTIVE',
  currency: 'ARS',
  licences: [
    {
      id: 'lic-1',
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 10 * DAY),
      endDate: new Date(Date.now() + 10 * DAY),
      activeUsersAllowed: 5,
      amountLicencesAllowed: 3,
      createdAt: new Date(),
      licenceType: { id: 'lt-1', label: 'Cooperativa', description: null },
      ...licence,
    },
  ],
});

const admin = (over: Record<string, unknown> = {}) => ({
  id: 'usr-old',
  email: 'old@coop.com',
  username: 'Old',
  state: 'ACTIVE',
  ...over,
});

/** A stored seat row as LICENCE_SEAT_SELECT returns it. */
const seatRow = (over: Record<string, unknown> = {}) => ({
  id: 'seat-1',
  seatNumber: 2,
  status: 'ASSIGNED',
  assignedAt: new Date('2026-11-01T00:00:00Z'),
  releasedAt: null,
  adminUser: admin(),
  zone: { id: 'zone-1', name: 'NORTE' },
  cooperativeCategory: { id: 'cat-1', code: 'A1', description: 'Socios' },
  fantasyName: 'La Rural',
  socialReason: null,
  tributaryCode: null,
  phone: null,
  address: null,
  locality: null,
  province: null,
  zipCode: null,
  secondaryContact: null,
  website: null,
  observation: null,
  ...over,
});

const assignDto = (over: Record<string, unknown> = {}) => ({
  username: 'Nuevo Admin',
  email: 'New@Coop.com ',
  password: 'Temporal#2026',
  zoneId: 'zone-1',
  cooperativeCategoryId: 'cat-1',
  fantasyName: ' La Rural ',
  socialReason: '',
  ...over,
});

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BusinessException);
    return { code: (error as BusinessException).code, status: (error as BusinessException).getStatus() };
  }
  throw new Error('expected a BusinessException');
};

describe('LicenceSeatBusiness (licenciador)', () => {
  let business: LicenceSeatBusiness;
  let repository: any;
  let cognito: any;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    repository = {
      findAccount: jest.fn().mockResolvedValue(seatAccount()),
      findSeats: jest.fn().mockResolvedValue([]),
      findSeat: jest.fn().mockResolvedValue(null),
    };
    cognito = {
      registerAdminUser: jest.fn().mockResolvedValue({ cognitoId: 'cog-new' }),
      deleteUser: jest.fn().mockResolvedValue(undefined),
      adminDisableUser: jest.fn().mockResolvedValue(undefined),
      adminEnableUser: jest.fn().mockResolvedValue(undefined),
      globalSignOut: jest.fn().mockResolvedValue(undefined),
    };
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      licenceSeat: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(({ create }) => Promise.resolve(seatRow({ ...create, adminUser: admin({ id: 'usr-new', email: 'new@coop.com', state: 'PENDING' }) }))),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve(seatRow({ ...data, adminUser: null, zone: null, cooperativeCategory: null }))),
      },
      menuModule: { findMany: jest.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]) },
      user: {
        create: jest.fn().mockResolvedValue({ id: 'usr-new' }),
        update: jest.fn().mockImplementation(({ where }) => Promise.resolve({ email: where.id === 'usr-old' ? 'old@coop.com' : 'x@coop.com' })),
      },
    };
    prisma = {
      $transaction: jest.fn().mockImplementation((fn: (client: unknown) => unknown) => fn(tx)),
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      zone: { findFirst: jest.fn().mockResolvedValue({ id: 'zone-1' }) },
      cooperativeCategory: { findFirst: jest.fn().mockResolvedValue({ id: 'cat-1' }) },
    };
    business = new LicenceSeatBusiness(prisma, repository, cognito);
  });

  describe('summary', () => {
    it('lists every seat of the licence, merging the stored ones, with the counts', async () => {
      repository.findSeats.mockResolvedValue([
        seatRow({ seatNumber: 1 }),
        seatRow({ seatNumber: 3, status: 'RELEASED', adminUser: null, releasedAt: new Date('2026-11-20T00:00:00Z') }),
      ]);
      const summary = await business.summary('acc-1');

      expect(summary.total).toBe(3);
      expect(summary.assigned).toBe(1);
      expect(summary.available).toBe(2);
      expect(summary.seats.map((seat) => seat.status)).toEqual(['ASSIGNED', 'AVAILABLE', 'AVAILABLE']);
      expect(summary.seats[0].code).toBe('acc-1C00030001');
      expect(summary.seats[0].licensee?.fantasyName).toBe('La Rural');
      // A released seat is available again and shows nothing of its former licensee.
      expect(summary.seats[2]).toMatchObject({ assigned: false, admin: null, licensee: null, zone: null });
      expect(summary.seats[2].releasedAt).toBe('2026-11-20T00:00:00.000Z');
      expect(summary.licence).toMatchObject({ id: 'lic-1', inForce: true, amountLicencesAllowed: 3 });
    });

    it('a licence without amountLicencesAllowed has no seats', async () => {
      repository.findAccount.mockResolvedValue(seatAccount({ amountLicencesAllowed: null }));
      expect(await business.summary('acc-1')).toMatchObject({ total: 0, assigned: 0, available: 0, seats: [] });
    });

    it('an unknown account is a 404 and an account without licence a 400', async () => {
      repository.findAccount.mockResolvedValueOnce(null);
      expect((await codeOf(business.summary('acc-x'))).status).toBe(404);
      repository.findAccount.mockResolvedValueOnce({ ...seatAccount(), licences: [] });
      await expect(business.summary('acc-1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findOne', () => {
    it('a seat outside 1..amountLicencesAllowed is a 404', async () => {
      await expect(business.findOne('acc-1', 4)).rejects.toBeInstanceOf(NotFoundException);
      await expect(business.findOne('acc-1', 0)).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.findSeat).not.toHaveBeenCalled();
    });

    it('a seat never assigned is AVAILABLE', async () => {
      expect(await business.findOne('acc-1', 2)).toMatchObject({ seatNumber: 2, status: 'AVAILABLE', admin: null });
    });
  });

  describe('assign (available → assigned)', () => {
    it('creates the administrator in Cognito and as a PENDING USER with every menu, and stores the licensee', async () => {
      const seat = await business.assign('acc-1', 2, assignDto());

      expect(cognito.registerAdminUser).toHaveBeenCalledWith({
        email: 'new@coop.com',
        username: 'Nuevo Admin',
        password: 'Temporal#2026',
        language: 'es',
      });
      expect(tx.$queryRaw).toHaveBeenCalled(); // the licence is locked
      expect(tx.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            licenceId: 'lic-1',
            cognitoId: 'cog-new',
            email: 'new@coop.com',
            role: 'USER',
            state: 'PENDING',
            currency: 'ARS',
            menuPermissions: { createMany: { data: [{ menuModuleId: 1 }, { menuModuleId: 2 }] } },
          }),
        }),
      );
      const upsert = tx.licenceSeat.upsert.mock.calls[0][0];
      expect(upsert.where).toEqual({ licenceId_seatNumber: { licenceId: 'lic-1', seatNumber: 2 } });
      expect(upsert.create).toMatchObject({
        accountId: 'acc-1',
        status: 'ASSIGNED',
        adminUserId: 'usr-new',
        zoneId: 'zone-1',
        cooperativeCategoryId: 'cat-1',
        fantasyName: 'La Rural',
        socialReason: null,
        releasedAt: null,
      });
      expect(upsert.create.assignedAt).toBeInstanceOf(Date);
      expect(seat).toMatchObject({ status: 'ASSIGNED', assigned: true });
      expect(cognito.adminDisableUser).not.toHaveBeenCalled();
    });

    it('a new administrator needs the temporary password (400, nothing created)', async () => {
      await expect(business.assign('acc-1', 2, assignDto({ password: undefined }))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('an email that already has a user is a 409 before calling Cognito', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'someone' });
      expect(await codeOf(business.assign('acc-1', 2, assignDto()))).toEqual({
        code: 'EMAIL_ALREADY_REGISTERED',
        status: 409,
      });
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('a licence that is not in force cannot assign (409 LICENCE_EXPIRED)', async () => {
      repository.findAccount.mockResolvedValue(seatAccount({ endDate: new Date(Date.now() - 2 * DAY) }));
      expect(await codeOf(business.assign('acc-1', 2, assignDto()))).toEqual({ code: 'LICENCE_EXPIRED', status: 409 });
      repository.findAccount.mockResolvedValue(seatAccount({ status: 'SUSPENDED' }));
      expect((await codeOf(business.assign('acc-1', 2, assignDto()))).code).toBe('LICENCE_EXPIRED');
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('a zone or category of another account is a 400 INVALID_REFERENCE', async () => {
      prisma.zone.findFirst.mockResolvedValue(null);
      expect(await codeOf(business.assign('acc-1', 2, assignDto()))).toEqual({ code: 'INVALID_REFERENCE', status: 400 });
      expect(prisma.zone.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'zone-1', accountId: 'acc-1' } }),
      );
      prisma.zone.findFirst.mockResolvedValue({ id: 'zone-1' });
      prisma.cooperativeCategory.findFirst.mockResolvedValue(null);
      expect((await codeOf(business.assign('acc-1', 2, assignDto()))).code).toBe('INVALID_REFERENCE');
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('a seat outside the licence is a 404', async () => {
      await expect(business.assign('acc-1', 9, assignDto())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('if the database fails the Cognito user is deleted', async () => {
      tx.user.create.mockRejectedValue(new Error('db down'));
      await expect(business.assign('acc-1', 2, assignDto())).rejects.toThrow('db down');
      expect(cognito.deleteUser).toHaveBeenCalledWith('new@coop.com');
    });

    it('a concurrent assignment of the same seat is a 409 LICENCE_SEAT_CHANGED (and compensates)', async () => {
      tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'ASSIGNED', adminUserId: 'usr-other' });
      expect((await codeOf(business.assign('acc-1', 2, assignDto()))).code).toBe('LICENCE_SEAT_CHANGED');
      expect(cognito.deleteUser).toHaveBeenCalledWith('new@coop.com');
      expect(tx.licenceSeat.upsert).not.toHaveBeenCalled();
    });

    it('a RELEASED seat is assigned again like an available one', async () => {
      repository.findSeat.mockResolvedValue(seatRow({ status: 'RELEASED', adminUser: null, assignedAt: null }));
      tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'RELEASED', adminUserId: null });
      await business.assign('acc-1', 2, assignDto());
      expect(cognito.registerAdminUser).toHaveBeenCalled();
      expect(tx.licenceSeat.upsert.mock.calls[0][0].update).toMatchObject({ status: 'ASSIGNED', releasedAt: null });
    });

    describe('a RELEASED seat that keeps its former administrator (INACTIVE)', () => {
      beforeEach(() => {
        repository.findSeat.mockResolvedValue(
          seatRow({ status: 'RELEASED', assignedAt: null, adminUser: admin({ state: 'INACTIVE' }) }),
        );
        tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'RELEASED', adminUserId: 'usr-old' });
      });

      it('same email: reactivates it (Cognito enabled, PENDING) instead of a 409 EMAIL_ALREADY_REGISTERED', async () => {
        await business.assign('acc-1', 2, assignDto({ email: ' Old@Coop.com', password: undefined, username: 'Vuelve' }));

        expect(prisma.user.findUnique).not.toHaveBeenCalled();
        expect(cognito.registerAdminUser).not.toHaveBeenCalled();
        expect(cognito.adminEnableUser).toHaveBeenCalledWith('old@coop.com');
        expect(tx.user.create).not.toHaveBeenCalled();
        expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'usr-old' }, data: { state: 'PENDING', username: 'Vuelve' } });
        expect(tx.licenceSeat.upsert.mock.calls[0][0].update).toMatchObject({ status: 'ASSIGNED', adminUserId: 'usr-old' });
        expect(cognito.adminDisableUser).not.toHaveBeenCalled();
      });

      it('same email, database fails: Cognito blocks it again', async () => {
        tx.licenceSeat.upsert.mockRejectedValue(new Error('db down'));
        await expect(business.assign('acc-1', 2, assignDto({ email: 'old@coop.com' }))).rejects.toThrow('db down');
        expect(cognito.adminDisableUser).toHaveBeenCalledWith('old@coop.com');
      });

      it('another email: creates the new administrator; the former one stays INACTIVE', async () => {
        await business.assign('acc-1', 2, assignDto());
        expect(cognito.adminEnableUser).not.toHaveBeenCalled();
        expect(tx.user.create).toHaveBeenCalled();
        expect(tx.user.update).not.toHaveBeenCalled();
        expect(tx.licenceSeat.upsert.mock.calls[0][0].update).toMatchObject({ adminUserId: 'usr-new' });
      });
    });
  });

  describe('assign on an assigned seat', () => {
    beforeEach(() => {
      repository.findSeat.mockResolvedValue(seatRow());
      tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'ASSIGNED', adminUserId: 'usr-old' });
    });

    it('same email: keeps the administrator (no password, no Cognito), renames it and keeps assignedAt', async () => {
      await business.assign('acc-1', 2, assignDto({ email: 'OLD@coop.com', password: undefined, username: 'Renombrado' }));

      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'usr-old' }, data: { username: 'Renombrado' } });
      const update = tx.licenceSeat.upsert.mock.calls[0][0].update;
      expect(update).toMatchObject({ adminUserId: 'usr-old', status: 'ASSIGNED' });
      expect(update.assignedAt).toEqual(new Date('2026-11-01T00:00:00Z'));
      expect(cognito.adminDisableUser).not.toHaveBeenCalled();
    });

    it('another email: deactivates the old administrator, creates the new one and closes the old in Cognito', async () => {
      await business.assign('acc-1', 2, assignDto());

      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'usr-old' }, data: { state: 'INACTIVE', activeSessionId: null } }),
      );
      expect(tx.user.create).toHaveBeenCalled();
      expect(tx.licenceSeat.upsert.mock.calls[0][0].update).toMatchObject({ adminUserId: 'usr-new' });
      expect(cognito.adminDisableUser).toHaveBeenCalledWith('old@coop.com');
      expect(cognito.globalSignOut).toHaveBeenCalledWith('old@coop.com');
    });
  });

  describe('release (assigned → released)', () => {
    beforeEach(() => {
      tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'ASSIGNED', adminUserId: 'usr-old' });
    });

    it('deactivates the administrator, clears the licensee and closes it in Cognito', async () => {
      const seat = await business.release('acc-1', 2);

      expect(tx.$queryRaw).toHaveBeenCalled();
      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'usr-old' }, data: { state: 'INACTIVE', activeSessionId: null } }),
      );
      const update = tx.licenceSeat.update.mock.calls[0][0];
      expect(update.where).toEqual({ id: 'seat-1' });
      expect(update.data).toMatchObject({
        status: 'RELEASED',
        zoneId: null,
        cooperativeCategoryId: null,
        fantasyName: null,
        observation: null,
        assignedAt: null,
      });
      expect(update.data.releasedAt).toBeInstanceOf(Date);
      // The former administrator stays linked (INACTIVE): the same email can get the seat back.
      expect(update.data).not.toHaveProperty('adminUserId');
      expect(seat).toMatchObject({ status: 'AVAILABLE', assigned: false });
      expect(cognito.adminDisableUser).toHaveBeenCalledWith('old@coop.com');
      expect(cognito.globalSignOut).toHaveBeenCalledWith('old@coop.com');
    });

    it('a seat that is not assigned is a 409 LICENCE_SEAT_NOT_ASSIGNED', async () => {
      tx.licenceSeat.findUnique.mockResolvedValue(null);
      expect(await codeOf(business.release('acc-1', 2))).toEqual({ code: 'LICENCE_SEAT_NOT_ASSIGNED', status: 409 });
      tx.licenceSeat.findUnique.mockResolvedValue({ id: 'seat-1', status: 'RELEASED', adminUserId: null });
      expect((await codeOf(business.release('acc-1', 2))).code).toBe('LICENCE_SEAT_NOT_ASSIGNED');
      expect(cognito.adminDisableUser).not.toHaveBeenCalled();
    });

    it('releases even with the licence expired, and a Cognito failure does not undo it', async () => {
      repository.findAccount.mockResolvedValue(seatAccount({ status: 'EXPIRED' }));
      cognito.adminDisableUser.mockRejectedValue(new Error('cognito down'));
      await expect(business.release('acc-1', 2)).resolves.toMatchObject({ status: 'AVAILABLE' });
      expect(tx.licenceSeat.update).toHaveBeenCalled();
    });
  });
});
