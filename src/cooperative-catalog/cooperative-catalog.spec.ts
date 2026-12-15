import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountCategory, Prisma, UserRole } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Caller } from '../auth/roles.guard';
import { ROLES_KEY } from '../auth/roles.decorator';
import { CHANNELS_KEY } from '../auth/channels.decorator';
import { Channel } from '../common/enums/channel.enum';
import { BusinessException } from '../common/exceptions/business.exception';
import { CooperativeCatalogService } from './cooperative-catalog.service';
import { CooperativeCatalogRepository } from './cooperative-catalog.repository';
import { CooperativeCatalogBusiness } from './businessLogic/cooperative-catalog.business';
import {
  CooperativeCategoryController,
  CooperativeZoneController,
} from './cooperative-catalog.controller';
import { CreateCooperativeCatalogDto } from './dto/create-cooperative-catalog.dto';

const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
const admin: Caller = { role: UserRole.ADMIN, accountId: 'coop-1' };
const user: Caller = { role: UserRole.USER, accountId: 'coop-1' };

const delegate = () => ({
  create: jest.fn().mockResolvedValue({ id: 'x' }),
  findMany: jest.fn().mockResolvedValue([]),
  findFirst: jest.fn(),
  update: jest.fn().mockResolvedValue({ id: 'x' }),
  delete: jest.fn().mockResolvedValue({ id: 'x' }),
});

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', { code, clientVersion: 'test' });

describe.each([
  { kind: 'zones' as const, model: 'cooperativeZone', label: 'zona' },
  { kind: 'categories' as const, model: 'cooperativeCategory', label: 'categoría' },
])('CooperativeCatalogService ($kind)', ({ kind, model, label }) => {
  let prisma: any;
  let service: CooperativeCatalogService;

  beforeEach(() => {
    prisma = {
      cooperativeZone: delegate(),
      cooperativeCategory: delegate(),
      account: { findUnique: jest.fn().mockResolvedValue({ category: AccountCategory.B }) },
    };
    const repository = new CooperativeCatalogRepository(prisma);
    service = new CooperativeCatalogService(repository, new CooperativeCatalogBusiness(repository));
  });

  it('creates in the caller account, never in one from the body', async () => {
    await service.create(kind, { code: 'N1', description: 'Norte' }, admin);
    expect(prisma[model].create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { code: 'N1', description: 'Norte', accountId: 'coop-1' } }),
    );
  });

  it('GENERAL_ADMIN creates in the account named by the query param', async () => {
    await service.create(kind, { code: 'N1', description: 'Norte' }, generalAdmin, 'coop-9');
    expect(prisma.account.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'coop-9' } }));
    expect(prisma[model].create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: 'coop-9' }) }),
    );
  });

  it('lists only the caller account, sorted by code (any role)', async () => {
    await service.findAll(kind, user);
    expect(prisma[model].findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'coop-1' }, orderBy: { code: 'asc' } }),
    );
  });

  it('rejects listing another account', async () => {
    await expect(service.findAll(kind, admin, 'coop-2')).rejects.toThrow(ForbiddenException);
    expect(prisma[model].findMany).not.toHaveBeenCalled();
  });

  it('is only for cooperatives: a Cat A account gets 403 ACCOUNT_NOT_COOPERATIVE', async () => {
    prisma.account.findUnique.mockResolvedValue({ category: AccountCategory.A });
    await expect(service.findAll(kind, admin)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ACCOUNT_NOT_COOPERATIVE' }),
    });
    await expect(service.create(kind, { code: 'N1', description: 'Norte' }, admin)).rejects.toThrow(
      BusinessException,
    );
    expect(prisma[model].create).not.toHaveBeenCalled();
  });

  it('a GENERAL_ADMIN naming an account that does not exist gets 404', async () => {
    prisma.account.findUnique.mockResolvedValue(null);
    await expect(service.findAll(kind, generalAdmin, 'nope')).rejects.toThrow(NotFoundException);
  });

  it('looks up by id within the caller account (another account is a 404)', async () => {
    prisma[model].findFirst.mockResolvedValue(null);
    await expect(service.findOne(kind, 'z1', admin)).rejects.toThrow(NotFoundException);
    expect(prisma[model].findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'z1', accountId: 'coop-1' } }),
    );
  });

  it('a duplicate code is a 409 that names the code', async () => {
    prisma[model].create.mockRejectedValue(prismaError('P2002'));
    await expect(service.create(kind, { code: 'N1', description: 'Norte' }, admin)).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'DUPLICATE_ENTRY',
        message: `Ya existe una ${label} con el código N1`,
      }),
    });
  });

  it('deleting one in use is a 409 RECORD_IN_USE (not the generic 400)', async () => {
    prisma[model].findFirst.mockResolvedValue({ id: 'z1', accountId: 'coop-1' });
    prisma[model].delete.mockRejectedValue(prismaError('P2003'));
    await expect(service.remove(kind, 'z1', admin)).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({ code: 'RECORD_IN_USE' }),
    });
  });

  it('updates only after checking ownership', async () => {
    prisma[model].findFirst.mockResolvedValue(null);
    await expect(service.update(kind, 'z1', { description: 'x' }, admin)).rejects.toThrow(NotFoundException);
    expect(prisma[model].update).not.toHaveBeenCalled();
  });
});

describe('Cooperative catalog controllers (roles and channels)', () => {
  const reflector = new Reflector();
  const rolesOf = (controller: any, method: string) =>
    reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [controller.prototype[method], controller]);

  it.each([CooperativeZoneController, CooperativeCategoryController])(
    '%p: every role of the account reads; only ADMIN and GENERAL_ADMIN write',
    (controller) => {
      for (const method of ['findAll', 'findOne']) {
        expect(rolesOf(controller, method)).toEqual(
          expect.arrayContaining([UserRole.GENERAL_ADMIN, UserRole.ADMIN, UserRole.USER]),
        );
      }
      for (const method of ['create', 'update', 'remove']) {
        expect(rolesOf(controller, method)).toEqual([UserRole.GENERAL_ADMIN, UserRole.ADMIN]);
      }
      expect(reflector.get(CHANNELS_KEY, controller)).toEqual([Channel.LicenceFront, Channel.Backoffice]);
    },
  );
});

describe('CreateCooperativeCatalogDto', () => {
  const check = async (body: object) => {
    const dto = plainToInstance(CreateCooperativeCatalogDto, body);
    return { dto, errors: await validate(dto) };
  };

  it('normalizes the code to uppercase and trims both fields', async () => {
    const { dto, errors } = await check({ code: ' n1a ', description: '  Norte  ' });
    expect(errors).toHaveLength(0);
    expect(dto).toEqual({ code: 'N1A', description: 'Norte' });
  });

  it.each(['', 'ABCDEFG', 'N-1', 'Ñ1'])('rejects the code %p', async (code) => {
    const { errors } = await check({ code, description: 'Norte' });
    expect(errors.map((error) => error.property)).toContain('code');
  });

  it('rejects an empty description', async () => {
    const { errors } = await check({ code: 'N1', description: '   ' });
    expect(errors.map((error) => error.property)).toContain('description');
  });
});
