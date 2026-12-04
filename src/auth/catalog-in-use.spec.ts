import { Prisma } from '@prisma/client';
import { CategoryService } from '../category/category.service';
import { CountryService } from '../country/country.service';
import { CountryRepository } from '../country/country.repository';
import { CropService } from '../crop/crop.service';
import { EntityCategoryService } from '../entity-category/entity-category.service';
import { EntityCategoryRepository } from '../entity-category/entity-category.repository';
import { FeatureModuleService } from '../feature-module/feature-module.service';
import { InputTypeService } from '../input-type/input-type.service';
import { LicenceTypeService } from '../licence-type/licence-type.service';
import { MenuModuleBusiness } from '../menu-module/businessLogic/menu-module.business';
import { MovementTypeService } from '../movement-type/movement-type.service';
import { SystemService } from '../system/system.service';

// The services only import the update DTOs as types; the mock keeps Jest away from the ESM build.
jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (base: new () => object) => class extends base {},
  OmitType: (base: new () => object) => class extends base {},
}));

const foreignKeyError = () =>
  new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', { code: 'P2003', clientVersion: 'test' });

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error) => ({ status: error.getStatus?.(), ...(error.getResponse?.() as object) }),
  );

/** A repository whose delete fails because the entry is still referenced (FK RESTRICT). */
const referencedRepository = () => ({
  findOne: jest.fn().mockResolvedValue({ id: 'x', code: 'AR' }),
  remove: jest.fn().mockRejectedValue(foreignKeyError()),
  isCodeInUse: jest.fn().mockResolvedValue(false),
});

/**
 * Global catalogs in use (e2e 2026-12): deleting one that data still uses is a 409 CATALOG_IN_USE
 * with a message for the user, and nothing is deleted nor left without its catalog entry.
 */
describe('Global catalogs: deleting an entry in use', () => {
  it.each([
    ['countries', (r: any) => new CountryService(r), 'el país'],
    ['crops', (r: any) => new CropService(r), 'el cultivo'],
    ['input categories', (r: any) => new CategoryService(r), 'la categoría de insumos'],
    ['input types', (r: any) => new InputTypeService(r), 'el tipo de insumo'],
    ['licence types', (r: any) => new LicenceTypeService(r), 'el tipo de licencia'],
    ['systems', (r: any) => new SystemService(r), 'el sistema'],
    ['modules', (r: any) => new FeatureModuleService(r), 'el módulo'],
    ['movement types', (r: any) => new MovementTypeService(r), 'el tipo de movimiento'],
  ])('%s: referenced by id (P2003) → 409 CATALOG_IN_USE in Spanish, without the id', async (_, build, what) => {
    const repository = referencedRepository();
    const error = await errorOf((build(repository) as any).remove('x'));
    expect(error).toEqual({ status: 409, code: 'CATALOG_IN_USE', message: expect.stringContaining(`No se puede borrar ${what}`) });
    expect((error as { message: string }).message).not.toContain('x ');
  });

  it('countries: also when only a code reference uses it (accounts, licences, companies…), before deleting', async () => {
    const repository = referencedRepository();
    repository.isCodeInUse.mockResolvedValue(true);
    expect(await errorOf(new CountryService(repository as any).remove('x'))).toEqual(
      expect.objectContaining({ status: 409, code: 'CATALOG_IN_USE' }),
    );
    expect(repository.isCodeInUse).toHaveBeenCalledWith('AR');
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it('countries: the code check looks at every table that keeps the country code as text', async () => {
    const count = () => ({ count: jest.fn().mockResolvedValue(0) });
    const prisma: any = {
      account: count(), licence: count(), company: count(), deposit: count(), socialEntity: count(), purchaseOrder: count(),
    };
    const repository = new CountryRepository(prisma);
    expect(await repository.isCodeInUse('AR')).toBe(false);
    prisma.deposit.count.mockResolvedValue(1);
    expect(await repository.isCodeInUse('AR')).toBe(true);
    for (const table of Object.values(prisma) as any[]) {
      expect(table.count).toHaveBeenCalledWith({ where: { countryCode: 'AR' } });
    }
  });

  it('third-party categories (kept as code, no FK): used by a third party or a transport document → 409', async () => {
    const prisma: any = {
      entityCategory: { findUnique: jest.fn().mockResolvedValue({ id: 'ec-1', code: 'CONTRACTOR' }), delete: jest.fn() },
      socialEntity: { count: jest.fn().mockResolvedValue(0) },
      transportDocument: { count: jest.fn().mockResolvedValue(2) },
    };
    const service = new EntityCategoryService(new EntityCategoryRepository(prisma));
    expect(await errorOf(service.remove('ec-1'))).toEqual(expect.objectContaining({ status: 409, code: 'CATALOG_IN_USE' }));
    expect(prisma.socialEntity.count).toHaveBeenCalledWith({ where: { categories: { has: 'CONTRACTOR' } } });
    expect(prisma.transportDocument.count).toHaveBeenCalledWith({ where: { entityCategoryCode: 'CONTRACTOR' } });
    expect(prisma.entityCategory.delete).not.toHaveBeenCalled();

    prisma.transportDocument.count.mockResolvedValue(0);
    prisma.entityCategory.delete.mockResolvedValue({ id: 'ec-1' });
    await service.remove('ec-1');
    expect(prisma.entityCategory.delete).toHaveBeenCalled();
  });

  it('menus with submenus → 409 CATALOG_IN_USE', async () => {
    const repository: any = {
      findLink: jest.fn().mockResolvedValue({ id: 1 }),
      findChildren: jest.fn().mockResolvedValue([{ id: 2 }]),
      remove: jest.fn(),
    };
    expect(await errorOf(new MenuModuleBusiness(repository).executeRemove(1))).toEqual(
      expect.objectContaining({ status: 409, code: 'CATALOG_IN_USE' }),
    );
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it('an entry nobody uses is deleted', async () => {
    const repository = referencedRepository();
    repository.remove.mockResolvedValue({ id: 'x' });
    expect(await new CropService(repository as any).remove('x')).toEqual({ id: 'x' });
  });
});

describe('Global catalogs: names that must not repeat (e2e 2026-12)', () => {
  const uniqueViolation = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

  it.each([
    ['crops', (r: any) => new CropService(r), 'Ya existe un cultivo con ese nombre'],
    ['movement types', (r: any) => new MovementTypeService(r), 'Ya existe un tipo de movimiento con ese nombre'],
  ])('%s: a repeated name (create or update) → 409 DUPLICATE_ENTRY saying what is repeated', async (_, build, message) => {
    const repository = {
      findOne: jest.fn().mockResolvedValue({ id: 'x' }),
      create: jest.fn().mockRejectedValue(uniqueViolation()),
      update: jest.fn().mockRejectedValue(uniqueViolation()),
    };
    const service = build(repository) as any;
    for (const call of [service.create({}), service.update('x', {})]) {
      expect(await errorOf(call)).toEqual({ status: 409, code: 'DUPLICATE_ENTRY', message });
    }
  });
});
