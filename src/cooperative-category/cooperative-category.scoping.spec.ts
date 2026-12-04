// `@nestjs/mapped-types` is ESM only: Jest cannot load it (see CLAUDE.md § 3).
jest.mock('@nestjs/mapped-types', () => ({ PartialType: (c: unknown) => c }));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { Caller } from '../auth/roles.guard';
import { CooperativeCategoryController } from './cooperative-category.controller';
import { CooperativeCategoryRepository } from './cooperative-category.repository';
import { CooperativeCategoryService } from './cooperative-category.service';

const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };
const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };

describe('CooperativeCategoryService (account scoping)', () => {
  let delegate: Record<'create' | 'findMany' | 'findFirst' | 'update' | 'delete', jest.Mock>;
  let service: CooperativeCategoryService;

  beforeEach(() => {
    delegate = {
      create: jest.fn().mockResolvedValue({ id: 'c1' }),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'c1', accountId: 'acc-1' }),
      update: jest.fn().mockResolvedValue({ id: 'c1' }),
      delete: jest.fn().mockResolvedValue({ id: 'c1' }),
    };
    service = new CooperativeCategoryService(new CooperativeCategoryRepository({ cooperativeCategory: delegate } as any));
  });

  it('is per-account data for every role (pattern of src/zone/)', () => {
    expect(Reflect.getMetadata(ROLES_KEY, CooperativeCategoryController)).toEqual(ACCOUNT_DATA_ROLES);
  });

  it('creates in the caller account with the code in upper case', async () => {
    await service.create({ code: ' soc1 ', description: ' Socios ' }, admin);
    expect(delegate.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { code: 'SOC1', description: 'Socios', accountId: 'acc-1' } }),
    );
  });

  it('GENERAL_ADMIN creates in the account of the query param', async () => {
    await service.create({ code: 'A', description: 'x' }, generalAdmin, 'acc-9');
    expect(delegate.create.mock.calls[0][0].data.accountId).toBe('acc-9');
  });

  it('lists only the caller account and rejects another one', async () => {
    await service.findAll(admin);
    expect(delegate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc-1' } }));
    expect(() => service.findAll(admin, 'acc-2')).toThrow(ForbiddenException);
  });

  it('by id: filtered by the caller account, another account is a 404', async () => {
    delegate.findFirst.mockResolvedValue(null);
    await expect(service.update('c9', { description: 'x' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(delegate.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c9', accountId: 'acc-1' } }));
    expect(delegate.update).not.toHaveBeenCalled();
  });

  it('update normalizes only what comes', async () => {
    await service.update('c1', { code: 'b2' }, admin);
    expect(delegate.update).toHaveBeenCalledWith(expect.objectContaining({ data: { code: 'B2' } }));
  });

  it('deleting a category used by an assigned seat is a 409', async () => {
    delegate.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'test' }),
    );
    await expect(service.remove('c1', admin)).rejects.toMatchObject({
      code: 'RECORD_IN_USE',
      status: 409,
      message: 'No se puede borrar la categoría: la usan lugares asignados del licenciador',
    });
  });
});
