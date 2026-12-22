import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { BusinessErrorCode } from '../common/exceptions/business.exception';
import { CorporateContractService } from './corporate-contract.service';
import { CorporateContractRepository } from './corporate-contract.repository';
import { CorporateContractBusiness } from './businessLogic/corporate-contract.business';

const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

const row = {
  id: 'cc-1',
  accountId: 'acc-1',
  code: 'C-1',
  description: 'Contrato',
  isActive: true,
  campaignId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  companies: [
    { companyId: 'co-1', participationPercentage: new Prisma.Decimal('60.5'), activity: null, company: { fantasyName: 'Acme' } },
  ],
};

describe('CorporateContractService (KAN-73)', () => {
  let prisma: any;
  let service: CorporateContractService;

  beforeEach(() => {
    prisma = {
      corporateContract: {
        create: jest.fn().mockResolvedValue(row),
        findMany: jest.fn().mockResolvedValue([row]),
        findFirst: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue(row),
        delete: jest.fn().mockResolvedValue(row),
      },
      campaign: { count: jest.fn().mockResolvedValue(1) },
      company: { findMany: jest.fn().mockResolvedValue([{ id: 'co-1' }, { id: 'co-2' }]) },
    };
    const repository = new CorporateContractRepository(prisma);
    service = new CorporateContractService(repository, new CorporateContractBusiness(repository));
  });

  const body = {
    code: 'C-1',
    description: 'Contrato',
    campaignId: 'camp-1',
    companies: [
      { companyId: 'co-1', participationPercentage: 60.5 },
      { companyId: 'co-2', participationPercentage: 39.5, activity: 'Siembra' },
    ],
  };

  it('creates the contract and its companies in one nested write, and answers numbers', async () => {
    const result = await service.create(body, admin);
    expect(prisma.corporateContract.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          code: 'C-1',
          description: 'Contrato',
          campaignId: 'camp-1',
          accountId: 'acc-1',
          companies: {
            create: [
              { companyId: 'co-1', participationPercentage: 60.5, activity: null },
              { companyId: 'co-2', participationPercentage: 39.5, activity: 'Siembra' },
            ],
          },
        },
      }),
    );
    expect(result.companies).toEqual([
      { companyId: 'co-1', companyName: 'Acme', participationPercentage: 60.5, activity: null },
    ]);
  });

  it('rejects companies and campaigns of another account, without writing', async () => {
    prisma.company.findMany.mockResolvedValue([{ id: 'co-1' }]);
    await expect(service.create(body, admin)).rejects.toMatchObject({ code: BusinessErrorCode.INVALID_REFERENCE });
    expect(prisma.company.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1', id: { in: ['co-1', 'co-2'] } } }),
    );

    prisma.company.findMany.mockResolvedValue([{ id: 'co-1' }, { id: 'co-2' }]);
    prisma.campaign.count.mockResolvedValue(0);
    await expect(service.create(body, admin)).rejects.toMatchObject({ code: BusinessErrorCode.INVALID_REFERENCE });
    expect(prisma.campaign.count).toHaveBeenCalledWith({ where: { id: 'camp-1', accountId: 'acc-1' } });
    expect(prisma.corporateContract.create).not.toHaveBeenCalled();
  });

  it('rejects more than 100 % before touching the base', async () => {
    const over = { ...body, companies: [{ companyId: 'co-1', participationPercentage: 70 }, { companyId: 'co-2', participationPercentage: 31 }] };
    await expect(service.create(over, admin)).rejects.toMatchObject({ code: BusinessErrorCode.PARTICIPATION_EXCEEDED });
    expect(prisma.company.findMany).not.toHaveBeenCalled();
  });

  it('update replaces the companies only when they are sent', async () => {
    await service.update('cc-1', { description: 'Nuevo' }, admin);
    expect(prisma.corporateContract.update.mock.calls[0][0].data).toEqual({ description: 'Nuevo' });

    await service.update('cc-1', { companies: [{ companyId: 'co-2', participationPercentage: 100 }] }, admin);
    expect(prisma.corporateContract.update.mock.calls[1][0].data).toEqual({
      companies: { deleteMany: {}, create: [{ companyId: 'co-2', participationPercentage: 100, activity: null }] },
    });
  });

  it('filters by code inside the account', async () => {
    await service.findAll(admin, undefined, 'C-1');
    expect(prisma.corporateContract.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1', code: 'C-1' } }),
    );
  });

  it('another account contract is 404; one in use is 409 on delete', async () => {
    prisma.corporateContract.findFirst.mockResolvedValueOnce(null);
    await expect(service.update('cc-9', { description: 'x' }, admin)).rejects.toThrow(NotFoundException);
    expect(prisma.corporateContract.update).not.toHaveBeenCalled();

    prisma.corporateContract.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: 'x' }),
    );
    await expect(service.remove('cc-1', admin)).rejects.toMatchObject({ code: 'RECORD_IN_USE', status: 409 });
  });
});
