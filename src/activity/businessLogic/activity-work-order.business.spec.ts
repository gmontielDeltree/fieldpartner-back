import { NotFoundException } from '@nestjs/common';
import { NumeratorType } from '@prisma/client';
import { ActivityBusiness } from './activity.business';

const tx = { tx: true };

describe('ActivityBusiness.stampWorkOrder (KAN-76 phase 5)', () => {
  let repo: Record<string, jest.Mock>;
  let numerators: { takeNext: jest.Mock };
  let business: ActivityBusiness;
  const locked = (over: Record<string, unknown> = {}) => ({ id: 'a-1', accountId: 'acc-1', withdrawalOrderId: null, workOrderNumber: null, ...over });

  beforeEach(() => {
    repo = {
      lock: jest.fn().mockResolvedValue(locked()),
      orderNumberOf: jest.fn().mockResolvedValue({ orderNumber: 7 }),
      update: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'a-1' }),
    };
    numerators = { takeNext: jest.fn().mockResolvedValue(31) };
    business = new ActivityBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, repo as any, {} as any, {} as any, {} as any, numerators as any);
  });

  it('without a withdrawal order: the next WORK_ORDER of the account, with the issue time', async () => {
    await business.stampWorkOrder('a-1', 'acc-1');
    expect(numerators.takeNext).toHaveBeenCalledWith('acc-1', NumeratorType.WORK_ORDER, tx);
    expect(repo.update).toHaveBeenCalledWith('a-1', { workOrderNumber: 31, workOrderIssuedAt: expect.any(Date) }, tx);
  });

  it('with a withdrawal order: its number (no numerator)', async () => {
    repo.lock.mockResolvedValueOnce(locked({ withdrawalOrderId: 'wo-1' }));
    await business.stampWorkOrder('a-1', 'acc-1');
    expect(numerators.takeNext).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('a-1', expect.objectContaining({ workOrderNumber: 7 }), tx);
  });

  it('already numbered: reprints keep it; another account is 404', async () => {
    repo.lock.mockResolvedValueOnce(locked({ workOrderNumber: 12 }));
    await business.stampWorkOrder('a-1', 'acc-1');
    expect(repo.update).not.toHaveBeenCalled();
    repo.lock.mockResolvedValueOnce(null);
    await expect(business.stampWorkOrder('a-1', 'acc-2')).rejects.toBeInstanceOf(NotFoundException);
  });
});
