import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AccountCategory,
  AccountStatus,
  LicenceAssignmentStatus,
  LicenceStatus,
  Prisma,
  UserRole,
  UserState,
} from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { ROLES_KEY } from '../auth/roles.decorator';
import { CHANNELS_KEY } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { LicenceAssignmentRepository } from './licence-assignment.repository';
import { LicenceAssignmentBusiness } from './businessLogic/licence-assignment.business';
import { LicenceAssignmentService } from './licence-assignment.service';
import { LicenceAssignmentController } from './licence-assignment.controller';
import { assertSeatInRange, assertWithinHectares, seatCode } from './licence-assignment.rules';

// ─── Rules ────────────────────────────────────────────────────────────────────

describe('licence-assignment rules', () => {
  it('seat code: type letter + total seats + seat number', () => {
    expect(seatCode('L', 3, 1)).toBe('L00030001');
    expect(seatCode('h', 120, 45)).toBe('H01200045');
  });

  it.each([0, 4, 1.5])('seat %p of a 3-seat licence is out of range', (seat) => {
    expect(() => assertSeatInRange(seat, 3)).toThrow(
      expect.objectContaining({ code: 'SEAT_OUT_OF_RANGE' }),
    );
  });

  it('hectares: within the max passes, over it is a 409 with the numbers', () => {
    expect(() => assertWithinHectares(1000, 600, 400, 'x')).not.toThrow();
    try {
      assertWithinHectares(1000, 600, 401, 'no entra');
      fail('should throw');
    } catch (error: any) {
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toMatchObject({
        code: 'HECTARE_LIMIT_EXCEEDED',
        message: 'no entra',
        details: { maxHectares: 1000, usedHectares: 600, requestedHectares: 401, availableHectares: 400 },
      });
    }
  });

  it('a max of 0 means no limit (Cat A accounts created before M103)', () => {
    expect(() => assertWithinHectares(0, 5000, 5000, 'x')).not.toThrow();
  });
});

// ─── Business ─────────────────────────────────────────────────────────────────

const poolLicence = {
  id: 'pool-1',
  status: LicenceStatus.ACTIVE,
  startDate: new Date('2026-01-01T00:00:00Z'),
  endDate: new Date('2026-12-31T00:00:00Z'),
  activeUsersAllowed: 3,
  amountLicencesAllowed: 3,
  licenceTypeId: 'ltype-l',
  licenceType: { label: 'L', allowedUsersCount: 5 },
};

const licensor = (overrides: object = {}) => ({
  id: 'coop-1',
  category: AccountCategory.B,
  status: AccountStatus.ACTIVE,
  denomination: 'Coop Sur',
  countryCode: 'AR',
  currency: 'ARS',
  maxHectares: 1000,
  licences: [poolLicence],
  ...overrides,
});

const row = (overrides: object = {}) => ({
  id: 'asg-1',
  seatNumber: 2,
  code: 'L00030002',
  status: LicenceAssignmentStatus.ASSIGNED,
  hectaresAllowed: 300,
  contact: 'Ana',
  email: 'ana@prod.com',
  fantasyName: 'La Ana',
  socialReason: null,
  tributaryCode: null,
  phone: null,
  address: null,
  locality: null,
  province: null,
  zipCode: null,
  observation: null,
  releasedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  zone: { id: 'z1', code: 'N1', description: 'Norte' },
  category: { id: 'c1', code: 'SOC', description: 'Socio' },
  licenseeAccount: {
    id: 'prod-1',
    denomination: 'La Ana',
    status: AccountStatus.ACTIVE,
    licences: [{ users: [{ username: 'ana', email: 'admin@prod.com', state: UserState.PENDING }] }],
  },
  ...overrides,
});

const assignBody = {
  contact: 'Juan',
  email: 'juan@prod.com',
  fantasyName: 'Don Juan',
  observation: '',
  hectaresAllowed: 400,
  zoneId: 'z1',
  categoryId: 'c1',
  admin: { username: 'juan', email: 'admin@juan.com', password: 'Temporal1!' },
};

function setup() {
  const prisma: any = {
    account: {
      findUnique: jest.fn().mockResolvedValue(licensor()),
      create: jest.fn().mockResolvedValue({ id: 'prod-new' }),
      update: jest.fn().mockResolvedValue({}),
    },
    licence: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    licenceAssignment: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(row({ id: 'asg-new' })),
      aggregate: jest.fn().mockResolvedValue({ _sum: { hectaresAllowed: 300 } }),
      create: jest.fn().mockResolvedValue({ id: 'asg-new' }),
      update: jest.fn().mockResolvedValue({}),
    },
    field: { groupBy: jest.fn().mockResolvedValue([]) },
    cooperativeZone: { findFirst: jest.fn().mockResolvedValue({ id: 'z1' }) },
    cooperativeCategory: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    menuModule: { findMany: jest.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]) },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  // The transaction client is the same mock: every query of the callback is visible.
  prisma.$transaction = jest.fn((callback: (tx: any) => unknown) => callback(prisma));
  const cognito: any = {
    registerAdminUser: jest.fn().mockResolvedValue({ cognitoId: 'cog-new' }),
    deleteUser: jest.fn().mockResolvedValue(undefined),
  };
  const repository = new LicenceAssignmentRepository(prisma);
  const business = new LicenceAssignmentBusiness(prisma, repository, cognito);
  return { prisma, cognito, business };
}

const lockedIds = (prisma: any) => prisma.$queryRaw.mock.calls.map((call: unknown[]) => call[1]);

describe('LicenceAssignmentBusiness', () => {
  describe('listSeats', () => {
    it('lists every seat of the licence, the assigned ones with the producer usage', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findMany.mockResolvedValue([row()]);
      prisma.field.groupBy.mockResolvedValue([
        { accountId: 'prod-1', _count: { _all: 2 }, _sum: { hectares: 120.456 } },
      ]);

      const result = await business.listSeats('coop-1');

      expect(result.seats.map((seat) => seat.code)).toEqual(['L00030001', 'L00030002', 'L00030003']);
      expect(result.seats[0].assignment).toBeNull();
      expect(result.seats[1].assignment?.licensee).toMatchObject({
        accountId: 'prod-1',
        fieldsCount: 2,
        hectaresUsed: 120.46,
        admin: { username: 'ana', email: 'admin@prod.com' },
      });
      expect(result.summary).toMatchObject({
        seats: 3,
        assigned: 1,
        available: 2,
        maxHectares: 1000,
        assignedHectares: 300,
        availableHectares: 700,
        licenceType: 'L',
      });
      // Usage counts only active fields.
      expect(prisma.field.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ where: { accountId: { in: ['prod-1'] }, archivedAt: null } }),
      );
    });

    it('a seat beyond the licence (reduced later) still shows its producer', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findMany.mockResolvedValue([row({ seatNumber: 5, code: 'L00050005' })]);
      const result = await business.listSeats('coop-1');
      expect(result.seats).toHaveLength(5);
      expect(result.seats[4].assignment?.code).toBe('L00050005');
      expect(result.summary.available).toBe(3);
    });

    it('is only for cooperatives: a Cat A account gets 403', async () => {
      const { prisma, business } = setup();
      prisma.account.findUnique.mockResolvedValue(licensor({ category: AccountCategory.A }));
      await expect(business.listSeats('acc-a')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'ACCOUNT_NOT_COOPERATIVE' }),
      });
    });
  });

  describe('assign', () => {
    it('creates the producer (Cat A account, licence, first ADMIN) and the assignment under the cooperative lock', async () => {
      const { prisma, cognito, business } = setup();

      await business.assign('coop-1', 1, assignBody as any);

      expect(cognito.registerAdminUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'admin@juan.com', password: 'Temporal1!' }),
      );
      expect(lockedIds(prisma)).toEqual(['coop-1']);
      const account = prisma.account.create.mock.calls[0][0].data;
      expect(account).toMatchObject({
        category: AccountCategory.A,
        denomination: 'Don Juan',
        countryCode: 'AR',
        maxHectares: 400,
        status: AccountStatus.ACTIVE,
      });
      expect(account.licences.create).toMatchObject({
        licenceTypeId: 'ltype-l',
        activeUsersAllowed: 5, // the licence type's users, not the pool's
        amountLicencesAllowed: 400,
        status: LicenceStatus.ACTIVE,
      });
      expect(account.licences.create.users.create).toMatchObject({
        cognitoId: 'cog-new',
        email: 'admin@juan.com',
        role: UserRole.ADMIN,
        state: UserState.PENDING,
        menuPermissions: { createMany: { data: [{ menuModuleId: 1 }, { menuModuleId: 2 }] } },
      });
      expect(prisma.licenceAssignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            licensorAccountId: 'coop-1',
            seatNumber: 1,
            code: 'L00030001',
            licenseeAccountId: 'prod-new',
            hectaresAllowed: 400,
            contact: 'Juan',
            fantasyName: 'Don Juan',
            observation: null, // '' is stored as null
          }),
        }),
      );
      expect(cognito.deleteUser).not.toHaveBeenCalled();
    });

    it('V3: over the cooperative hectares is a 409 and the Cognito user is removed', async () => {
      const { prisma, cognito, business } = setup();
      prisma.licenceAssignment.aggregate.mockResolvedValue({ _sum: { hectaresAllowed: 700 } });

      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'HECTARE_LIMIT_EXCEEDED',
          details: expect.objectContaining({ maxHectares: 1000, usedHectares: 700, requestedHectares: 400 }),
        }),
      });
      expect(prisma.account.create).not.toHaveBeenCalled();
      expect(cognito.deleteUser).toHaveBeenCalledWith('admin@juan.com');
    });

    it('a seat taken is a 409 before calling Cognito', async () => {
      const { prisma, cognito, business } = setup();
      prisma.licenceAssignment.findFirst.mockResolvedValue(row({ seatNumber: 1 }));
      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SEAT_ALREADY_ASSIGNED' }),
      });
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('a seat taken by a concurrent request (unique index) is a 409 and Cognito is rolled back', async () => {
      const { prisma, cognito, business } = setup();
      prisma.licenceAssignment.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: 'licence_assignments_seat_assigned_key' },
        }),
      );
      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SEAT_ALREADY_ASSIGNED' }),
      });
      expect(cognito.deleteUser).toHaveBeenCalledWith('admin@juan.com');
    });

    it('a seat out of the licence is a 400 before calling Cognito', async () => {
      const { cognito, business } = setup();
      await expect(business.assign('coop-1', 4, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SEAT_OUT_OF_RANGE' }),
      });
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('zone and category must be of the cooperative', async () => {
      const { prisma, cognito, business } = setup();
      prisma.cooperativeZone.findFirst.mockResolvedValue(null);
      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INVALID_REFERENCE', details: { fields: ['zoneId'] } }),
      });
      expect(prisma.cooperativeZone.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'z1', accountId: 'coop-1' } }),
      );
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('an admin email already registered is a 409 before calling Cognito', async () => {
      const { prisma, cognito, business } = setup();
      prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'EMAIL_ALREADY_REGISTERED' }),
      });
      expect(cognito.registerAdminUser).not.toHaveBeenCalled();
    });

    it('without an active licence there is nothing to assign', async () => {
      const { prisma, business } = setup();
      prisma.account.findUnique.mockResolvedValue(
        licensor({ licences: [{ ...poolLicence, status: LicenceStatus.EXPIRED }] }),
      );
      await expect(business.assign('coop-1', 1, assignBody as any)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'LICENCE_NOT_ACTIVE' }),
      });
    });
  });

  describe('update', () => {
    it('V3 counts the other seats only, and the producer follows (maxHectares, licence, name)', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findFirst.mockResolvedValue(row());
      prisma.licenceAssignment.aggregate.mockResolvedValue({ _sum: { hectaresAllowed: 500 } });

      await business.update('coop-1', 2, { hectaresAllowed: 500, fantasyName: 'Ana SA' });

      expect(prisma.licenceAssignment.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { not: 'asg-1' } }) }),
      );
      expect(lockedIds(prisma)).toEqual(['coop-1', 'prod-1']); // cooperative first, then producer
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { maxHectares: 500, denomination: 'Ana SA' },
      });
      expect(prisma.licence.updateMany).toHaveBeenCalledWith({
        where: { accountId: 'prod-1' },
        data: { amountLicencesAllowed: 500 },
      });
    });

    it('V3 on edit: over the cooperative hectares is a 409', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findFirst.mockResolvedValue(row());
      prisma.licenceAssignment.aggregate.mockResolvedValue({ _sum: { hectaresAllowed: 800 } });
      await expect(business.update('coop-1', 2, { hectaresAllowed: 300 + 1 })).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'HECTARE_LIMIT_EXCEEDED' }),
      });
      expect(prisma.licenceAssignment.update).not.toHaveBeenCalled();
    });

    it('cannot leave the producer with fewer hectares than its fields already have', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findFirst.mockResolvedValue(row());
      prisma.field.groupBy.mockResolvedValue([
        { accountId: 'prod-1', _count: { _all: 3 }, _sum: { hectares: 250.5 } },
      ]);
      await expect(business.update('coop-1', 2, { hectaresAllowed: 200 })).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'HECTARE_LIMIT_EXCEEDED' }),
      });
    });

    it('editing a free seat is a 404', async () => {
      const { business } = setup();
      await expect(business.update('coop-1', 1, { contact: 'x' })).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SEAT_NOT_ASSIGNED' }),
      });
    });
  });

  describe('release', () => {
    it('keeps the assignment as history and deactivates the producer account', async () => {
      const { prisma, business } = setup();
      prisma.licenceAssignment.findFirst.mockResolvedValue(row());

      await business.release('coop-1', 2);

      expect(prisma.licenceAssignment.update).toHaveBeenCalledWith({
        where: { id: 'asg-1' },
        data: { status: LicenceAssignmentStatus.RELEASED, releasedAt: expect.any(Date) },
      });
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'prod-1' },
        data: { status: AccountStatus.INACTIVE },
      });
    });
  });
});

// ─── Scoping, roles and channels ──────────────────────────────────────────────

describe('LicenceAssignmentService (account scoping)', () => {
  const business: any = { listSeats: jest.fn(), assign: jest.fn() };
  const service = new LicenceAssignmentService(business);
  const user: Caller = { role: UserRole.USER, accountId: 'coop-1' };
  const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };

  it('works on the caller account; naming another one is a 403', () => {
    service.list(user);
    expect(business.listSeats).toHaveBeenCalledWith('coop-1');
    expect(() => service.list(user, 'coop-2')).toThrow(ForbiddenException);
  });

  it('a GENERAL_ADMIN names the cooperative with ?accountId=', () => {
    service.assign(1, {} as any, generalAdmin, 'coop-9');
    expect(business.assign).toHaveBeenCalledWith('coop-9', 1, {});
  });
});

describe('LicenceAssignmentController (roles and channels)', () => {
  const reflector = new Reflector();
  const rolesOf = (method: keyof LicenceAssignmentController) =>
    reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      LicenceAssignmentController.prototype[method],
      LicenceAssignmentController,
    ]);

  it('every role of the cooperative reads; only ADMIN and GENERAL_ADMIN write', () => {
    expect(rolesOf('list')).toEqual(expect.arrayContaining([UserRole.ADMIN, UserRole.USER]));
    expect(rolesOf('findSeat')).toEqual(expect.arrayContaining([UserRole.ADMIN, UserRole.USER]));
    for (const method of ['assign', 'update', 'release'] as const) {
      expect(rolesOf(method)).toEqual([UserRole.GENERAL_ADMIN, UserRole.ADMIN]);
    }
    expect(reflector.get(CHANNELS_KEY, LicenceAssignmentController)).toEqual([
      Channel.LicenceFront,
      Channel.Backoffice,
    ]);
  });
});
