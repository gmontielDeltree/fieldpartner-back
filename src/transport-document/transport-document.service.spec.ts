import { NotFoundException } from '@nestjs/common';
import { Prisma, TransportDocumentStatus, UserRole } from '@prisma/client';
import { TransportDocumentService } from './transport-document.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;
const general = { id: 'g1', role: UserRole.GENERAL_ADMIN, accountId: 'acc-0' } as any;

const row = () => ({
  id: 'td-1',
  accountId: 'acc-1',
  documentNumber: 'CP-1',
  issueDate: new Date('2026-12-02T00:00:00.000Z'),
  expirationDate: null,
  quotaDate: null,
  departureDate: new Date('2026-12-03T00:00:00.000Z'),
  contract: { contractNumber: 7 },
  estimatedKg: new Prisma.Decimal(30000),
  grossKg: new Prisma.Decimal(30000),
  tareKg: new Prisma.Decimal(12000),
  netKg: new Prisma.Decimal(18000),
  kmToTravel: null,
  referenceRate: new Prisma.Decimal(1.5),
  rateTT: null,
  status: TransportDocumentStatus.GENERATED,
});

describe('TransportDocumentService (KAN-73)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: TransportDocumentService;

  beforeEach(() => {
    repository = { findAll: jest.fn().mockResolvedValue([row()]), findOne: jest.fn().mockResolvedValue(null) };
    business = { create: jest.fn(), update: jest.fn(), deliver: jest.fn().mockResolvedValue([]) };
    service = new TransportDocumentService(repository as any, business as any);
  });

  it('lists the caller account as numbers and YYYY-MM-DD, with the contract number', async () => {
    const [dto] = await service.findAll(admin, { documentNumber: 'CP-1' });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { documentNumber: 'CP-1' });
    expect(dto).toMatchObject({
      contractNumber: 7,
      issueDate: '2026-12-02',
      departureDate: '2026-12-03',
      expirationDate: null,
      netKg: 18000,
      referenceRate: 1.5,
    });
    expect(dto).not.toHaveProperty('contract');
    await expect(service.findAll(admin, { accountId: 'acc-2' })).rejects.toThrow();
  });

  it('a document of another account is a 404', async () => {
    await expect(service.findOne('td-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith('td-1', 'acc-1');
  });

  it('edits go through the business scoped to the caller (GENERAL_ADMIN: any account)', async () => {
    business.update.mockResolvedValue(row());
    await service.update('td-1', { observations: 'x' } as any, admin);
    expect(business.update).toHaveBeenCalledWith('td-1', 'acc-1', { observations: 'x' });
    await service.update('td-1', {} as any, general);
    expect(business.update).toHaveBeenLastCalledWith('td-1', undefined, {});
  });

  it('delivering is for the caller account; another one in ?accountId= is a 403', async () => {
    await service.deliver(['td-1'], admin);
    expect(business.deliver).toHaveBeenCalledWith('acc-1', ['td-1']);
    await expect(service.deliver(['td-1'], admin, 'acc-2')).rejects.toThrow();
  });
});
