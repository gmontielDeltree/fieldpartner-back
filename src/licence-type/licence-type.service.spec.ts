import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateLicenceTypeDto } from './dto/create-licence-type.dto';
import { LicenceTypeRepository } from './licence-type.repository';
import { LicenceTypeService } from './licence-type.service';

// The update DTO uses PartialType (ESM only in @nestjs/mapped-types); a pass-through is enough here.
jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (base: new () => object) => class extends base {},
}));

/** Licence types with the seed's systems (`sys-basic`, not UUIDs) — e2e 2026-12. */
describe('LicenceTypeService — systemId', () => {
  let prisma: any;
  let service: LicenceTypeService;

  beforeEach(() => {
    prisma = {
      system: { count: jest.fn().mockResolvedValue(1) },
      licenceType: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ltype-c', label: 'C' }),
        create: jest.fn().mockResolvedValue({ id: 'lt-new' }),
        update: jest.fn().mockResolvedValue({ id: 'ltype-c' }),
      },
    };
    service = new LicenceTypeService(new LicenceTypeRepository(prisma));
  });

  it('the body takes the id of a system as it is stored (the seed uses sys-basic…), but not an empty one', async () => {
    expect(await validate(plainToInstance(CreateLicenceTypeDto, { label: 'C', systemId: 'sys-basic' }))).toEqual([]);
    expect(await validate(plainToInstance(CreateLicenceTypeDto, { label: 'C', systemId: null }))).toEqual([]);
    const errors = await validate(plainToInstance(CreateLicenceTypeDto, { label: 'C', systemId: '' }));
    expect(errors.map((e) => e.property)).toEqual(['systemId']);
  });

  it('PATCH of a seed licence type with a seed system is written', async () => {
    await service.update('ltype-c', { systemId: 'sys-pro', allowedUsersCount: 5 });
    expect(prisma.system.count).toHaveBeenCalledWith({ where: { id: 'sys-pro' } });
    expect(prisma.licenceType.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ltype-c' }, data: { systemId: 'sys-pro', allowedUsersCount: 5 } }),
    );
  });

  it('a system that does not exist is a 400 INVALID_REFERENCE and nothing is written', async () => {
    prisma.system.count.mockResolvedValue(0);
    const error = await service.create({ label: 'C', systemId: 'sys-nope' }).catch((e) => e);
    expect(error.getStatus()).toBe(400);
    expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'INVALID_REFERENCE', details: { systemId: 'sys-nope' } }));
    expect(prisma.licenceType.create).not.toHaveBeenCalled();
  });

  it('without systemId (or null, to detach it) there is nothing to check', async () => {
    await service.update('ltype-c', { label: 'L' });
    await service.update('ltype-c', { systemId: null });
    expect(prisma.system.count).not.toHaveBeenCalled();
  });
});
