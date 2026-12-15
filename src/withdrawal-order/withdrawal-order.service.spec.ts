import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { WithdrawalOrderService } from './withdrawal-order.service';

const row = {
  id: 'wo-1',
  accountId: 'acc-1',
  orderNumber: 3,
  items: [{ id: 'i1', originalAmount: new Prisma.Decimal(2.5), withdrawnAmount: new Prisma.Decimal(1) }],
};
const user = { id: 'u1', role: UserRole.USER, accountId: 'acc-1' } as any;
const admin = { id: 'ga', role: UserRole.GENERAL_ADMIN, accountId: null } as any;

describe('WithdrawalOrderService (scoping)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: WithdrawalOrderService;

  beforeEach(() => {
    repository = {
      findOne: jest.fn(async (id: string, accountId?: string) => (accountId && accountId !== 'acc-1' ? null : row)),
      findAll: jest.fn().mockResolvedValue([row]),
      withdrawalsOf: jest.fn().mockResolvedValue([{ id: 'w1', itemId: 'i1', amount: new Prisma.Decimal(1) }]),
    };
    business = {
      create: jest.fn().mockResolvedValue(row),
      confirm: jest.fn().mockResolvedValue(row),
      remove: jest.fn().mockResolvedValue(row),
    };
    service = new WithdrawalOrderService(repository as any, business as any);
  });

  it('lists only the caller account and returns amounts as numbers', async () => {
    const [order] = await service.findAll(user, { orderNumber: 3 });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { orderNumber: 3 });
    expect(order.items[0]).toEqual(expect.objectContaining({ originalAmount: 2.5, withdrawnAmount: 1 }));
  });

  it('an order of another account is a 404 for every operation and never reaches the business', async () => {
    const other = { ...user, accountId: 'acc-2' };
    await expect(service.findOne('wo-1', other)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.withdrawals('wo-1', other)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.confirm('wo-1', { withdrawalDate: '2026-11-30', items: [{ itemId: 'i1', amount: 1 }] }, other),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('wo-1', other)).rejects.toBeInstanceOf(NotFoundException);
    expect(business.confirm).not.toHaveBeenCalled();
    expect(business.remove).not.toHaveBeenCalled();
  });

  it('confirm and remove run on the order account, with the caller as the user', async () => {
    await service.confirm('wo-1', { withdrawalDate: '2026-11-30', items: [{ itemId: 'i1', amount: 1 }] }, admin);
    expect(business.confirm).toHaveBeenCalledWith('wo-1', 'acc-1', 'ga', expect.anything(), undefined);
    await service.remove('wo-1', user);
    expect(business.remove).toHaveBeenCalledWith('wo-1', 'acc-1');
  });

  it('creates in the caller account; another account is a 403', async () => {
    await service.create({ items: [] } as any, user);
    expect(business.create).toHaveBeenCalledWith('acc-1', expect.anything(), undefined);
    await expect(service.create({ items: [] } as any, user, 'acc-2')).rejects.toThrow();
  });
});
