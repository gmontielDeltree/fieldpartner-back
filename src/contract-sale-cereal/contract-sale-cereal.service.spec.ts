import { NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { ContractSaleCerealService } from './contract-sale-cereal.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;
const general = { id: 'g1', role: UserRole.GENERAL_ADMIN, accountId: 'acc-0' } as any;

describe('ContractSaleCerealService (KAN-73)', () => {
  let repository: Record<string, jest.Mock>;
  let business: Record<string, jest.Mock>;
  let service: ContractSaleCerealService;

  beforeEach(() => {
    repository = {
      findAll: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      deliveredKgOf: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, 320]))),
      findDeliveryDate: jest.fn().mockResolvedValue({ id: 'd1' }),
      updateDeliveryDate: jest.fn(async (id, data) => ({
        id,
        deliveryDate: new Date('2027-03-01T00:00:00.000Z'),
        kg: new Prisma.Decimal(400),
        deliveredKg: data.deliveredKg === undefined ? null : new Prisma.Decimal(data.deliveredKg ?? 0),
        isCompleted: data.isCompleted ?? false,
      })),
    };
    business = { create: jest.fn(), update: jest.fn() };
    service = new ContractSaleCerealService(repository as any, business as any);
  });

  it('lists the caller account; another account in ?accountId= is a 403', async () => {
    await service.findAll(admin, { contractNumber: 3 });
    expect(repository.findAll).toHaveBeenCalledWith('acc-1', { contractNumber: 3 });
    await expect(service.findAll(admin, { accountId: 'acc-2' })).rejects.toThrow();
  });

  it('every contract comes with its delivered kg (deposit certificates), not stored in the contract', async () => {
    repository.findAll.mockResolvedValue([{ id: 'csc-1', contractDate: new Date('2026-12-02T00:00:00.000Z'), kg: new Prisma.Decimal(1000), deliveryDates: [], brokerPercentage: null, brokerAmountValue: null, commissionAgentPercentage: null, commissionAgentAmountValue: null, kms: null, quintalQuote: null, valueQuote: null, usdQuote: null, valueUsdQuote: null, amountValue: null, valueCollected: null }]);
    const [dto] = await service.findAll(admin, {});
    expect(repository.deliveredKgOf).toHaveBeenCalledWith(['csc-1']);
    expect(dto).toMatchObject({ id: 'csc-1', deliveredKg: 320 });
    expect(dto.overDeliveredKg).toBe(0);
    // Over-delivery is not blocked, only reported.
    repository.deliveredKgOf.mockResolvedValueOnce(new Map([['csc-1', 1250]]));
    const [over] = await service.findAll(admin, {});
    expect(over).toMatchObject({ deliveredKg: 1250, kg: 1000, overDeliveredKg: 250 });
  });

  it('a contract of another account is a 404', async () => {
    await expect(service.findOne('csc-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith('csc-1', 'acc-1');
  });

  it('edits go through the business scoped to the caller (GENERAL_ADMIN: any account)', async () => {
    business.update.mockRejectedValue(new NotFoundException());
    await expect(service.update('csc-1', { kg: 1 } as any, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(business.update).toHaveBeenCalledWith('csc-1', 'acc-1', { kg: 1 });
    await service.update('csc-1', { kg: 1 } as any, general).catch(() => undefined);
    expect(business.update).toHaveBeenLastCalledWith('csc-1', undefined, { kg: 1 });
  });

  it('delivery tracking: only a date of a contract of the account; writes only what comes', async () => {
    const dto = await service.updateDeliveryDate('csc-1', 'd1', { deliveredKg: 380, isCompleted: true }, admin);
    expect(repository.findDeliveryDate).toHaveBeenCalledWith('csc-1', 'd1', 'acc-1');
    expect(repository.updateDeliveryDate).toHaveBeenCalledWith('d1', { deliveredKg: 380, isCompleted: true });
    expect(dto).toEqual({ id: 'd1', deliveryDate: '2027-03-01', kg: 400, deliveredKg: 380, isCompleted: true });

    repository.findDeliveryDate.mockResolvedValue(null);
    await expect(service.updateDeliveryDate('csc-1', 'd1', { isCompleted: true }, admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
