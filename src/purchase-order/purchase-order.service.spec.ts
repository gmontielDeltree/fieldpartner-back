import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { requestHash } from '../common/idempotency/idempotency';
import { NumeratorType, UserRole } from '@prisma/client';
import { Caller } from '../auth/roles.guard';
import { PurchaseOrderService } from './purchase-order.service';
import { PurchaseOrderRepository } from './purchase-order.repository';
import { computeTotals } from './businessLogic/purchase-order-data';

const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };

const items = [
  { inputId: 'in-1', supplyAmount: 10, unitPrice: 2.5, unitMeasurement: 'kg' },
  { inputId: 'in-2', supplyAmount: 3, unitPrice: 100 },
];

describe('computeTotals', () => {
  it('subtotal of the lines plus percentages, rounded to cents', () => {
    expect(computeTotals(items, 21, 1.5)).toEqual({ subtotal: 325, taxValue: 68.25, otherValue: 4.88, totalValue: 398.13 });
    expect(computeTotals([], 21)).toEqual({ subtotal: 0, taxValue: 0, otherValue: 0, totalValue: 0 });
  });
});

describe('PurchaseOrderService (KAN-72)', () => {
  let prisma: any;
  let tx: any;
  let numerators: { takeNext: jest.Mock };
  let service: PurchaseOrderService;

  beforeEach(() => {
    tx = { purchaseOrder: { create: jest.fn().mockResolvedValue({ id: 'po-1' }) } };
    prisma = {
      $transaction: jest.fn((fn: (t: any) => unknown) => fn(tx)),
      purchaseOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'po-1' }),
        delete: jest.fn().mockResolvedValue({ id: 'po-1' }),
      },
      socialEntity: { findFirst: jest.fn().mockResolvedValue({ id: 'se-1' }) },
      input: { findMany: jest.fn().mockResolvedValue([{ id: 'in-1' }, { id: 'in-2' }]) },
    };
    numerators = { takeNext: jest.fn().mockResolvedValue(7) };
    service = new PurchaseOrderService(new PurchaseOrderRepository(prisma, numerators as any));
  });

  it('creates with the next PURCHASE_ORDER number inside the transaction, the lines and the totals', async () => {
    await service.create({ businessId: 'se-1', taxPercentage: 10, creationDate: '2026-11-30', items }, admin);
    expect(numerators.takeNext).toHaveBeenCalledWith('acc-1', NumeratorType.PURCHASE_ORDER, tx);
    const { data } = tx.purchaseOrder.create.mock.calls[0][0];
    expect(data).toMatchObject({
      accountId: 'acc-1',
      orderNumber: 7,
      businessId: 'se-1',
      subtotal: 325,
      taxValue: 32.5,
      totalValue: 357.5,
      creationDate: new Date('2026-11-30T00:00:00.000Z'),
      items: { create: [expect.objectContaining({ inputId: 'in-1', unitMeasurement: 'kg' }), expect.objectContaining({ inputId: 'in-2', unitMeasurement: null })] },
    });
    expect(data).not.toHaveProperty('items.create.0.id');
  });

  it('Idempotency-Key: the key goes in the create transaction; a repeat returns the order without taking another number', async () => {
    const body = { businessId: 'se-1', taxPercentage: 10, creationDate: '2026-11-30', items };
    tx.$queryRaw = jest.fn().mockResolvedValue([{ id: 'ik-1' }]);
    tx.idempotencyKey = { findUnique: jest.fn(), update: jest.fn() };
    await service.create(body, admin, undefined, 'po-key');
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(numerators.takeNext).toHaveBeenCalledTimes(1);

    tx.$queryRaw = jest.fn().mockResolvedValue([]);
    tx.idempotencyKey.findUnique.mockResolvedValue({
      endpoint: 'POST /purchase-orders',
      requestHash: requestHash('POST /purchase-orders', body),
      response: { id: 'po-1', orderNumber: 7 },
    });
    expect(await service.create(body, admin, undefined, 'po-key')).toEqual({ id: 'po-1', orderNumber: 7 });
    expect(numerators.takeNext).toHaveBeenCalledTimes(1);
  });

  it('without a date the order is dated today', async () => {
    await service.create({ items }, admin);
    const { data } = tx.purchaseOrder.create.mock.calls[0][0];
    expect(data.creationDate.toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });

  it('GENERAL_ADMIN needs ?accountId= and a non-admin cannot target another account', async () => {
    await expect(service.create({ items }, generalAdmin)).rejects.toThrow();
    expect(() => service.findAll(admin, 'acc-2')).toThrow(ForbiddenException);
  });

  it('rejects a supplier of another account and unknown inputs, without taking a number', async () => {
    prisma.socialEntity.findFirst.mockResolvedValueOnce(null);
    await expect(service.create({ businessId: 'se-x', items }, admin)).rejects.toThrow(BadRequestException);
    expect(prisma.socialEntity.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'se-x', accountId: 'acc-1' } }));
    prisma.input.findMany.mockResolvedValueOnce([{ id: 'in-1' }]);
    await expect(service.create({ items }, admin)).rejects.toThrow(/in-2/);
    expect(numerators.takeNext).not.toHaveBeenCalled();
  });

  it('finds an order by number inside the account', async () => {
    await service.findAll(admin, undefined, 12);
    expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'acc-1', orderNumber: 12 } }));
  });

  it('update replaces the lines when sent and recomputes the totals', async () => {
    prisma.purchaseOrder.findFirst.mockResolvedValue({ id: 'po-1', accountId: 'acc-1', taxPercentage: 21, otherPercentage: 0, items });
    await service.update('po-1', { items: [{ inputId: 'in-1', supplyAmount: 4, unitPrice: 10 }] }, admin);
    const { data } = prisma.purchaseOrder.update.mock.calls[0][0];
    expect(data).toMatchObject({ subtotal: 40, taxValue: 8.4, totalValue: 48.4, items: { deleteMany: {}, create: [expect.objectContaining({ inputId: 'in-1' })] } });
  });

  it('update without lines keeps them and recomputes with the new percentage', async () => {
    prisma.purchaseOrder.findFirst.mockResolvedValue({ id: 'po-1', accountId: 'acc-1', taxPercentage: 21, otherPercentage: 0, items });
    await service.update('po-1', { taxPercentage: 0, commercialTerms: '30 días' }, admin);
    const { data } = prisma.purchaseOrder.update.mock.calls[0][0];
    expect(data).toMatchObject({ subtotal: 325, taxValue: 0, totalValue: 325, commercialTerms: '30 días' });
    expect(data).not.toHaveProperty('items');
  });

  it('another account order is a 404', async () => {
    prisma.purchaseOrder.findFirst.mockResolvedValue(null);
    await expect(service.remove('po-x', admin)).rejects.toThrow(NotFoundException);
    expect(prisma.purchaseOrder.delete).not.toHaveBeenCalled();
  });
});
