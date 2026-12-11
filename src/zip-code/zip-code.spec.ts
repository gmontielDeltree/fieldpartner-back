import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ZipCodeQueryDto } from './dto/zip-code-query.dto';
import { CreateZipCodeDto } from './dto/create-zip-code.dto';
import { ZipCodeRepository } from './zip-code.repository';
import { ZipCodeService } from './zip-code.service';
import { ZIP_CODE_SEARCH_LIMIT, ZIP_CODE_SELECT } from './dto/zip-code.dto';

// @nestjs/mapped-types is ESM only (see catalog-roles.spec.ts).
jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (base: new () => object) => class extends base {},
}));

describe('ZipCode catalog', () => {
  describe('ZipCodeQueryDto', () => {
    const parse = async (raw: Record<string, unknown>) => {
      const dto = plainToInstance(ZipCodeQueryDto, raw);
      return { dto, errors: await validate(dto) };
    };

    it('normalizes country and code (trim + upper case)', async () => {
      const { dto, errors } = await parse({ countryCode: ' ar ', code: ' b7000 ' });
      expect(errors).toHaveLength(0);
      expect(dto).toEqual({ countryCode: 'AR', code: 'B7000' });
    });

    it.each([
      [{ code: '7000' }, 'countryCode'],
      [{ countryCode: 'ARG', code: '7000' }, 'countryCode'],
      [{ countryCode: 'AR' }, 'code'],
      [{ countryCode: 'AR', code: '   ' }, 'code'],
    ])('rejects %j (%s)', async (raw, property) => {
      const { errors } = await parse(raw);
      expect(errors.map((e) => e.property)).toContain(property);
    });
  });

  describe('CreateZipCodeDto', () => {
    it('requires locality and state', async () => {
      const dto = plainToInstance(CreateZipCodeDto, { countryCode: 'AR', code: '7000', locality: ' ', state: '' });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property).sort()).toEqual(['locality', 'state']);
    });
  });

  describe('ZipCodeRepository.search', () => {
    it('filters by country + code with the response select and a cap', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const repo = new ZipCodeRepository({ zipCode: { findMany } } as any);
      await repo.search({ countryCode: 'AR', code: '7000' });
      expect(findMany).toHaveBeenCalledWith({
        select: ZIP_CODE_SELECT,
        where: { countryCode: 'AR', code: '7000' },
        orderBy: [{ locality: 'asc' }, { state: 'asc' }],
        take: ZIP_CODE_SEARCH_LIMIT,
      });
    });
  });

  describe('ZipCodeService', () => {
    const repository = {
      create: jest.fn(),
      search: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };
    const service = new ZipCodeService(repository as unknown as ZipCodeRepository);

    beforeEach(() => jest.resetAllMocks());

    it('returns the localities of a code', async () => {
      const rows = [{ id: 1, countryCode: 'AR', code: '7000', locality: 'TANDIL', state: 'BUENOS AIRES' }];
      repository.search.mockResolvedValue(rows);
      await expect(service.findAll({ countryCode: 'AR', code: '7000' })).resolves.toEqual(rows);
    });

    it.each(['findOne', 'update', 'remove'] as const)('%s of a missing id is a 404', async (method) => {
      repository.findOne.mockResolvedValue(null);
      const call = method === 'update' ? service.update(9, { locality: 'X' }) : service[method](9);
      await expect(call).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
      expect(repository.remove).not.toHaveBeenCalled();
    });
  });
});
