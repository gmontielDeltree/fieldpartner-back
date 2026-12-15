import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { ExitFieldService } from './exit-field.service';

const D = (n: number) => new Prisma.Decimal(n);
const row = {
  id: 'ef-1',
  accountId: 'acc-1',
  grossWeight: D(30000),
  tareWeight: D(12000),
  netWeight: D(18000),
  humidityPercentage: D(2),
  mermaPercentage: D(0),
  volatilePercentage: D(0),
  otherPercentage: D(0),
  totalMerma: D(2),
  kgNet: D(17640),
};
const user = { id: 'u1', role: UserRole.USER, accountId: 'acc-1' } as any;

describe('ExitFieldService (scoping)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: ExitFieldService;

  beforeEach(() => {
    repository = {
      findOne: jest.fn(async (_id: string, accountId?: string) => (accountId && accountId !== 'acc-1' ? null : row)),
      findAll: jest.fn().mockResolvedValue([row]),
    };
    business = { create: jest.fn().mockResolvedValue(row) };
    service = new ExitFieldService(repository as any, business as any);
  });

  it('lists only the caller account and returns the weights as numbers', async () => {
    const [exit] = await service.findAll(user, { campaignId: 'c1' });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { campaignId: 'c1' });
    expect(exit).toEqual(expect.objectContaining({ netWeight: 18000, kgNet: 17640, totalMerma: 2 }));
  });

  it('an exit of another account is a 404', async () => {
    await expect(service.findOne('ef-1', { ...user, accountId: 'acc-2' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates in the caller account with the caller as the user; another account is a 403', async () => {
    await service.create({} as any, user);
    expect(business.create).toHaveBeenCalledWith('acc-1', 'u1', expect.anything(), undefined);
    await expect(service.create({} as any, user, 'acc-2')).rejects.toThrow();
  });
});
