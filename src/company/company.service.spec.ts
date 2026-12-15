import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { CompanyService } from './company.service';
import { CompanyRepository } from './company.repository';

const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

describe('CompanyService (KAN-73)', () => {
  let prisma: any;
  let service: CompanyService;

  beforeEach(() => {
    prisma = {
      company: {
        create: jest.fn().mockResolvedValue({ id: 'co-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'co-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'co-1' }),
      },
    };
    service = new CompanyService(new CompanyRepository(prisma));
  });

  const body = { fantasyName: 'Acme', socialReason: 'Acme SA', tributaryCode: '30-1' };

  it('creates in the caller account', async () => {
    await service.create(body, admin);
    expect(prisma.company.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { ...body, accountId: 'acc-1' } }),
    );
  });

  it('GENERAL_ADMIN needs ?accountId= to create; a non-admin cannot target another account', async () => {
    expect(() => service.create(body, generalAdmin)).toThrow();
    await service.create(body, generalAdmin, 'acc-9');
    expect(prisma.company.create.mock.calls[0][0].data.accountId).toBe('acc-9');
    expect(() => service.findAll(admin, 'acc-2')).toThrow(ForbiddenException);
  });

  it('lists only the account companies, oldest first', async () => {
    await service.findAll(admin);
    expect(prisma.company.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1' }, orderBy: [{ createdAt: 'asc' }, { fantasyName: 'asc' }] }),
    );
  });

  it('another account company is 404 (get, update, delete)', async () => {
    prisma.company.findFirst.mockResolvedValue(null);
    await expect(service.findOne('co-9', admin)).rejects.toThrow(NotFoundException);
    await expect(service.update('co-9', { phone: '1' }, admin)).rejects.toThrow(NotFoundException);
    await expect(service.remove('co-9', admin)).rejects.toThrow(NotFoundException);
    expect(prisma.company.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'co-9', accountId: 'acc-1' } }));
    expect(prisma.company.update).not.toHaveBeenCalled();
    expect(prisma.company.delete).not.toHaveBeenCalled();
  });

  it('deleting a company still used by a contract is 409', async () => {
    prisma.company.findFirst.mockResolvedValue({ id: 'co-1', accountId: 'acc-1' });
    prisma.company.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'x' }),
    );
    await expect(service.remove('co-1', admin)).rejects.toMatchObject({ code: 'RECORD_IN_USE', status: 409 });
  });
});
