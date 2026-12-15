import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { SocialEntityService } from './social-entity.service';
import { SocialEntityRepository } from './social-entity.repository';
import { socialEntityColumns } from './businessLogic/social-entity-data';

const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

describe('SocialEntityService (KAN-72)', () => {
  let prisma: any;
  let service: SocialEntityService;

  beforeEach(() => {
    prisma = {
      socialEntity: {
        create: jest.fn().mockResolvedValue({ id: 'se-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'se-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'se-1' }),
      },
      entityCategory: {
        findMany: jest.fn().mockResolvedValue([{ code: 'CONTRACTOR' }, { code: 'AGRONOMIST' }]),
      },
    };
    service = new SocialEntityService(new SocialEntityRepository(prisma));
  });

  it('creates in the caller account, without repeated categories', async () => {
    await service.create({ businessName: 'Agro SA', categories: ['CONTRACTOR', 'CONTRACTOR'] }, admin);
    expect(prisma.socialEntity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ businessName: 'Agro SA', categories: ['CONTRACTOR'], accountId: 'acc-1' }),
      }),
    );
  });

  it('GENERAL_ADMIN needs ?accountId= to create', async () => {
    await expect(service.create({ fullName: 'Juan' }, generalAdmin)).rejects.toThrow();
    await service.create({ fullName: 'Juan' }, generalAdmin, 'acc-9');
    expect(prisma.socialEntity.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: 'acc-9' }) }),
    );
  });

  it('a non-admin cannot target another account', async () => {
    expect(() => service.findAll(admin, 'acc-2')).toThrow(ForbiddenException);
  });

  it('rejects a third party without a name', async () => {
    await expect(service.create({ fullName: ' ', businessName: null }, admin)).rejects.toThrow(BadRequestException);
    expect(prisma.socialEntity.create).not.toHaveBeenCalled();
  });

  it('rejects unknown categories', async () => {
    await expect(service.create({ fullName: 'Juan', categories: ['CONTRACTOR', 'NOPE'] }, admin)).rejects.toThrow(
      /NOPE/,
    );
    expect(prisma.socialEntity.create).not.toHaveBeenCalled();
  });

  it('filters the list by category inside the account', async () => {
    await service.findAll(admin, undefined, 'AGRONOMIST');
    expect(prisma.socialEntity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1', categories: { has: 'AGRONOMIST' } } }),
    );
  });

  it('another account third party is a 404', async () => {
    prisma.socialEntity.findFirst.mockResolvedValue(null);
    await expect(service.findOne('se-x', admin)).rejects.toThrow(NotFoundException);
    expect(prisma.socialEntity.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'se-x', accountId: 'acc-1' } }),
    );
    await expect(service.remove('se-x', admin)).rejects.toThrow(NotFoundException);
    expect(prisma.socialEntity.delete).not.toHaveBeenCalled();
  });

  it('update keeps the stored name when the body does not send one, and refuses clearing both', async () => {
    prisma.socialEntity.findFirst.mockResolvedValue({ id: 'se-1', fullName: null, businessName: 'Agro SA' });
    await service.update('se-1', { phone: '341' }, admin);
    expect(prisma.socialEntity.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'se-1' }, data: expect.objectContaining({ phone: '341' }) }),
    );
    await expect(service.update('se-1', { businessName: null }, admin)).rejects.toThrow(BadRequestException);
  });

  it('deleting a third party still in use is a 409', async () => {
    prisma.socialEntity.findFirst.mockResolvedValue({ id: 'se-1' });
    prisma.socialEntity.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'x' }),
    );
    await expect(service.remove('se-1', admin)).rejects.toMatchObject({ code: 'RECORD_IN_USE', status: 409 });
  });

  it('logo: null is the DB null and undefined leaves it alone', () => {
    expect(socialEntityColumns({ fullName: 'x', logoFile: null }).logoFile).toBe(Prisma.DbNull);
    expect(socialEntityColumns({ fullName: 'x' }).logoFile).toBeUndefined();
    expect(socialEntityColumns({ fullName: 'x' }).categories).toBeUndefined();
    expect(socialEntityColumns({ logoFile: { originalName: 'a.png', uniqueName: 'u.png' } }).logoFile).toEqual({
      originalName: 'a.png',
      uniqueName: 'u.png',
    });
  });
});
