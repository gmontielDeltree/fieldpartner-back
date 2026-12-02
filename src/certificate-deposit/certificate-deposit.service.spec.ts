import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { CertificateDepositService } from './certificate-deposit.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;

const row = () => ({
  id: 'cd-1',
  accountId: 'acc-1',
  coe: '3300-1',
  issueDate: new Date('2026-12-02T00:00:00.000Z'),
  netWeight: new Prisma.Decimal(1000.5),
  storageRate: null,
  createdAt: new Date('2026-12-02T12:00:00.000Z'),
  updatedAt: new Date('2026-12-02T12:00:00.000Z'),
  transports: [
    {
      id: 'r1',
      transportDocumentId: 'td-1',
      transportDocument: { documentNumber: 'CP-1', contractId: 'csc-1' },
      documentDate: null,
      netKg: new Prisma.Decimal(600.25),
      dryingRate: new Prisma.Decimal(1.5),
    },
    {
      id: 'r2',
      transportDocumentId: 'td-2',
      transportDocument: { documentNumber: 'CP-2', contractId: 'csc-1' },
      documentDate: new Date('2026-11-30T00:00:00.000Z'),
      netKg: new Prisma.Decimal(400),
      dryingRate: null,
    },
  ],
});

describe('CertificateDepositService (KAN-73)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: CertificateDepositService;

  beforeEach(() => {
    repository = { findAll: jest.fn().mockResolvedValue([row()]), findOne: jest.fn().mockResolvedValue(null) };
    business = { create: jest.fn().mockResolvedValue(row()) };
    service = new CertificateDepositService(repository as any, business as any);
  });

  it('lists the caller account: numbers, YYYY-MM-DD, rows with their document and the delivered kg', async () => {
    const [dto] = await service.findAll(admin, { coe: '3300-1' });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { coe: '3300-1' });
    expect(dto).toMatchObject({ issueDate: '2026-12-02', netWeight: 1000.5, storageRate: null, deliveredKg: 1000.25 });
    expect(dto.createdAt).toBeInstanceOf(Date);
    expect(dto.transports[0]).toEqual({
      id: 'r1', transportDocumentId: 'td-1', documentNumber: 'CP-1', contractId: 'csc-1', documentDate: null, netKg: 600.25, dryingRate: 1.5,
    });
    expect(dto.transports[1].documentDate).toBe('2026-11-30');
    await expect(service.findAll(admin, { accountId: 'acc-2' })).rejects.toThrow();
  });

  it('a certificate of another account is a 404; create goes to the caller account', async () => {
    await expect(service.findOne('cd-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith('cd-1', 'acc-1');
    await service.create({ coe: 'x', transports: [] } as any, admin);
    expect(business.create).toHaveBeenCalledWith('acc-1', { coe: 'x', transports: [] });
    await expect(service.create({} as any, admin, 'acc-2')).rejects.toThrow();
  });
});
