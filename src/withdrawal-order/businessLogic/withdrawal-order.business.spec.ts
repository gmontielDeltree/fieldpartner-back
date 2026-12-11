import { InOutDirection, NumeratorType, Prisma, StockItemType, WithdrawalState } from '@prisma/client';
import { encodeResponse, requestHash } from '../../common/idempotency/idempotency';
import { WithdrawalOrderBusiness, WITHDRAWAL_SOURCE } from './withdrawal-order.business';

const D = (n: number) => new Prisma.Decimal(n);
const tx = { tx: true };

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse().code,
  );

const stockKey = (over: Record<string, unknown> = {}) => ({
  itemType: StockItemType.SUPPLY,
  inputId: 'in-1',
  cropId: null,
  campaignId: 'c1',
  zafra: '',
  depositId: 'd1',
  location: '',
  nroLot: '',
  ...over,
});

const orderRow = (items: { id: string; original: number; withdrawn?: number; inputId?: string }[], over = {}) => ({
  id: 'wo-1',
  accountId: 'acc-1',
  orderNumber: 7,
  state: WithdrawalState.PENDING,
  campaignId: 'c1',
  items: items.map((i) => ({
    id: i.id,
    inputId: i.inputId ?? 'in-1',
    depositId: 'd1',
    location: '',
    nroLot: '',
    originalAmount: D(i.original),
    withdrawnAmount: D(i.withdrawn ?? 0),
  })),
  ...over,
});


/** The transaction as the idempotency table sees it: `stored` = a previous use of the key. */
const withIdempotency = (target: any, stored?: { endpoint: string; body: unknown; response: unknown }) =>
  Object.assign(target, {
    $queryRaw: jest.fn().mockResolvedValue(stored ? [] : [{ id: 'ik-1' }]),
    idempotencyKey: {
      findUnique: jest.fn().mockResolvedValue(
        stored && { endpoint: stored.endpoint, requestHash: requestHash(stored.endpoint, stored.body), response: encodeResponse(stored.response) },
      ),
      update: jest.fn(),
    },
  });

describe('WithdrawalOrderBusiness', () => {
  let orders: Record<string, jest.Mock>;
  let numerators: { takeNext: jest.Mock };
  let stock: { reserveWithin: jest.Mock; moveWithin: jest.Mock };
  let stocks: { findMatchingSupplyStock: jest.Mock; movementTypeByName: jest.Mock };
  let business: WithdrawalOrderBusiness;
  let current: ReturnType<typeof orderRow>;

  beforeEach(() => {
    current = orderRow([{ id: 'i1', original: 10 }, { id: 'i2', original: 5, inputId: 'in-2' }]);
    orders = {
      campaignOf: jest.fn().mockResolvedValue({ id: 'c1' }),
      socialEntitiesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      usableInputs: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id, unitMeasurement: 'lt' }))),
      depositsOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      create: jest.fn(async (data) => ({ id: 'wo-1', ...data })),
      lockOrder: jest.fn(),
      findOne: jest.fn(async () => current),
      setWithdrawn: jest.fn(),
      insertWithdrawals: jest.fn(),
      setState: jest.fn(),
      delete: jest.fn(async () => current),
      isActivityReservation: jest.fn().mockResolvedValue(false),
    };
    numerators = { takeNext: jest.fn().mockResolvedValue(7) };
    stock = { reserveWithin: jest.fn(), moveWithin: jest.fn() };
    stocks = {
      findMatchingSupplyStock: jest.fn().mockResolvedValue(stockKey({ location: 'A' })),
      movementTypeByName: jest.fn().mockResolvedValue({ id: 'mvt-withdraw' }),
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new WithdrawalOrderBusiness(prisma as any, orders as any, numerators as any, stock as any, stocks as any);
  });

  const dto = (items: Record<string, unknown>[], over = {}) => ({
    campaignId: 'c1',
    withdrawId: 'se-1',
    items: items as any,
    ...over,
  });

  describe('create', () => {
    it('takes the CLIENT number and reserves what each line has pending, in the same transaction', async () => {
      await business.create(
        'acc-1',
        dto([
          { inputId: 'in-1', depositId: 'd1', originalAmount: 10, withdrawnAmount: 4 },
          { inputId: 'in-2', depositId: 'd1', originalAmount: 5, withdrawnAmount: 5 },
        ]),
      );
      expect(numerators.takeNext).toHaveBeenCalledWith('acc-1', NumeratorType.CLIENT, tx);
      const data = orders.create.mock.calls[0][0];
      expect(data).toEqual(expect.objectContaining({ accountId: 'acc-1', orderNumber: 7, state: WithdrawalState.PARTIAL }));
      // The fully withdrawn line reserves nothing; the other one its 6 pending, on the matching row.
      expect(stock.reserveWithin).toHaveBeenCalledWith(tx, 'acc-1', [{ key: stockKey({ location: 'A' }), delta: 6 }]);
    });

    it('without a balance row it reserves on the line identity under the order campaign', async () => {
      stocks.findMatchingSupplyStock.mockResolvedValue(null);
      await business.create('acc-1', dto([{ inputId: 'in-1', depositId: 'd1', location: ' B ', originalAmount: 3 }]));
      expect(stock.reserveWithin).toHaveBeenCalledWith(tx, 'acc-1', [{ key: stockKey({ location: 'B' }), delta: 3 }]);
    });

    it('a line born completely withdrawn leaves the order COMPLETED and reserves nothing', async () => {
      await business.create('acc-1', dto([{ inputId: 'in-1', depositId: 'd1', originalAmount: 3, withdrawnAmount: 3 }]));
      expect(orders.create.mock.calls[0][0].state).toBe(WithdrawalState.COMPLETED);
      expect(stock.reserveWithin).not.toHaveBeenCalled();
    });

    it('rejects references of another account (400) before taking a number', async () => {
      orders.depositsOf.mockResolvedValue([]);
      expect(await codeOf(business.create('acc-1', dto([{ inputId: 'in-1', depositId: 'd9', originalAmount: 1 }])))).toBe(
        'INVALID_REFERENCE',
      );
      orders.depositsOf.mockImplementation(async (_acc, ids: string[]) => ids.map((id) => ({ id })));
      orders.socialEntitiesOf.mockResolvedValue([]);
      expect(await codeOf(business.create('acc-1', dto([{ inputId: 'in-1', depositId: 'd1', originalAmount: 1 }])))).toBe(
        'INVALID_REFERENCE',
      );
      expect(numerators.takeNext).not.toHaveBeenCalled();
    });

    it('a line more withdrawn than asked is rejected', async () => {
      expect(
        await codeOf(
          business.create('acc-1', dto([{ inputId: 'in-1', depositId: 'd1', originalAmount: 1, withdrawnAmount: 2 }])),
        ),
      ).toBe('WITHDRAWAL_EXCEEDS_PENDING');
    });
  });

  describe('confirm', () => {
    const confirmDto = (items: { itemId: string; amount: number }[], over = {}) => ({
      withdrawalDate: '2026-11-30T12:00:00.000Z',
      items,
      ...over,
    });

    it('locks the order, takes the stock out releasing the reservation, and records the history', async () => {
      await business.confirm('wo-1', 'acc-1', 'u1', confirmDto([{ itemId: 'i1', amount: 4 }]));
      expect(orders.lockOrder).toHaveBeenCalledWith('wo-1', tx);
      expect(stock.moveWithin).toHaveBeenCalledWith(
        tx,
        'acc-1',
        'u1',
        [
          {
            key: stockKey({ location: 'A' }),
            direction: InOutDirection.OUT,
            amount: 4,
            releaseReserved: 4,
            unitMeasurement: 'lt',
          },
        ],
        expect.objectContaining({
          movementTypeId: 'mvt-withdraw',
          voucher: '7',
          sourceType: WITHDRAWAL_SOURCE,
          sourceId: 'wo-1',
        }),
      );
      expect(orders.setWithdrawn).toHaveBeenCalledWith('i1', D(4), tx);
      expect(orders.insertWithdrawals).toHaveBeenCalledWith(
        [expect.objectContaining({ itemId: 'i1', userId: 'u1', amount: D(4) })],
        tx,
      );
      expect(orders.setState).toHaveBeenCalledWith('wo-1', WithdrawalState.PARTIAL, tx);
    });

    it('COMPLETED only when every line of the order is withdrawn, not just the confirmed ones', async () => {
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 10 }]));
      expect(orders.setState).toHaveBeenLastCalledWith('wo-1', WithdrawalState.PARTIAL, tx);
      current = orderRow([{ id: 'i1', original: 10 }, { id: 'i2', original: 5, withdrawn: 5 }]);
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 10 }]));
      expect(orders.setState).toHaveBeenLastCalledWith('wo-1', WithdrawalState.COMPLETED, tx);
    });

    it('skipStock: no movement, but the reservation of what is withdrawn is released (it was left reserved forever)', async () => {
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i2', amount: 5 }], { skipStock: true }));
      expect(stock.moveWithin).not.toHaveBeenCalled();
      expect(stock.reserveWithin).toHaveBeenCalledWith(tx, 'acc-1', [{ key: stockKey({ location: 'A' }), delta: -5 }]);
      expect(orders.setWithdrawn).toHaveBeenCalledWith('i2', D(5), tx);
    });

    it('skipStock without a balance row: nothing to release', async () => {
      stocks.findMatchingSupplyStock.mockResolvedValue(null);
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 2 }], { skipStock: true }));
      expect(stock.reserveWithin).not.toHaveBeenCalled();
      expect(orders.setState).toHaveBeenCalledWith('wo-1', WithdrawalState.PARTIAL, tx);
    });

    it('PENDING → PARTIAL → COMPLETED by successive withdrawals; a repeat after COMPLETED is 409 and moves nothing', async () => {
      current = orderRow([{ id: 'i1', original: 10 }]);
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 4 }]));
      expect(orders.setState).toHaveBeenLastCalledWith('wo-1', WithdrawalState.PARTIAL, tx);
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 4 }], { state: WithdrawalState.PARTIAL });
      await business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 6 }]));
      expect(orders.setState).toHaveBeenLastCalledWith('wo-1', WithdrawalState.COMPLETED, tx);
      expect(stock.moveWithin).toHaveBeenCalledTimes(2);

      // The same request again (double click, retry): the order is COMPLETED now.
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 10 }], { state: WithdrawalState.COMPLETED });
      expect(await codeOf(business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 6 }])))).toBe(
        'WITHDRAWAL_ORDER_COMPLETED',
      );
      expect(stock.moveWithin).toHaveBeenCalledTimes(2);
    });

    it('a PARTIAL order: the same withdrawal repeated cannot pass what is pending (409, no second outflow)', async () => {
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 6 }], { state: WithdrawalState.PARTIAL });
      expect(await codeOf(business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 6 }])))).toBe(
        'WITHDRAWAL_EXCEEDS_PENDING',
      );
      expect(stock.moveWithin).not.toHaveBeenCalled();
    });

    it('rejects more than pending (409) and a completed order (409), without touching the stock', async () => {
      expect(await codeOf(business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i2', amount: 6 }])))).toBe(
        'WITHDRAWAL_EXCEEDS_PENDING',
      );
      current = orderRow([{ id: 'i1', original: 1, withdrawn: 1 }], { state: WithdrawalState.COMPLETED });
      expect(await codeOf(business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 1 }])))).toBe(
        'WITHDRAWAL_ORDER_COMPLETED',
      );
      expect(stock.moveWithin).not.toHaveBeenCalled();
      expect(orders.setWithdrawn).not.toHaveBeenCalled();
    });

    it('a stock rejection (not enough and no negative) leaves the order untouched', async () => {
      stock.moveWithin.mockRejectedValue(new Error('INSUFFICIENT_STOCK'));
      await expect(business.confirm('wo-1', 'acc-1', null, confirmDto([{ itemId: 'i1', amount: 4 }]))).rejects.toThrow(
        'INSUFFICIENT_STOCK',
      );
      expect(orders.setWithdrawn).not.toHaveBeenCalled();
      expect(orders.insertWithdrawals).not.toHaveBeenCalled();
    });
  });

  describe('Idempotency-Key', () => {
    afterEach(() => {
      delete (tx as any).$queryRaw;
      delete (tx as any).idempotencyKey;
    });

    it('create: first use takes the number and stores the order; a repeat returns it without a new number or reservation', async () => {
      const body = dto([{ inputId: 'in-1', depositId: 'd1', originalAmount: 10 }]);
      withIdempotency(tx);
      await business.create('acc-1', body, { key: 'wo-k', endpoint: 'POST /withdrawal-orders', body });
      expect(numerators.takeNext).toHaveBeenCalledTimes(1);

      withIdempotency(tx, { endpoint: 'POST /withdrawal-orders', body, response: { id: 'wo-1', orderNumber: 7 } });
      const again: any = await business.create('acc-1', body, { key: 'wo-k', endpoint: 'POST /withdrawal-orders', body });
      expect(again).toEqual({ id: 'wo-1', orderNumber: 7 });
      expect(numerators.takeNext).toHaveBeenCalledTimes(1);
      expect(stock.reserveWithin).toHaveBeenCalledTimes(1);
    });

    it('confirm: a retried withdrawal (same key) does not take the stock out twice, even with stock still pending', async () => {
      const body = { withdrawalDate: '2026-11-30T12:00:00.000Z', items: [{ itemId: 'i1', amount: 4 }] };
      const endpoint = 'POST /withdrawal-orders/wo-1/withdrawals';
      withIdempotency(tx, { endpoint, body, response: { id: 'wo-1', state: 'PARTIAL' } });
      const again: any = await business.confirm('wo-1', 'acc-1', null, body, { key: 'c-1', endpoint, body });
      expect(again.state).toBe('PARTIAL');
      expect(stock.moveWithin).not.toHaveBeenCalled();
      expect(orders.setWithdrawn).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('releases what each line had pending and deletes the order', async () => {
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 4 }, { id: 'i2', original: 5, withdrawn: 5 }]);
      await business.remove('wo-1', 'acc-1');
      expect(stock.reserveWithin).toHaveBeenCalledWith(tx, 'acc-1', [{ key: stockKey({ location: 'A' }), delta: -6 }]);
      expect(orders.delete).toHaveBeenCalledWith('wo-1', tx);
    });

    it('without a balance row there is nothing to release', async () => {
      stocks.findMatchingSupplyStock.mockResolvedValue(null);
      await business.remove('wo-1', 'acc-1');
      expect(stock.reserveWithin).not.toHaveBeenCalled();
      expect(orders.delete).toHaveBeenCalled();
    });

    it('a PARTIAL order is deleted (releases what is still pending)', async () => {
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 4 }], { state: WithdrawalState.PARTIAL });
      await business.remove('wo-1', 'acc-1');
      expect(orders.delete).toHaveBeenCalled();
    });

    it('a COMPLETED order is a 409 WITHDRAWAL_ORDER_COMPLETED and nothing is touched', async () => {
      current = orderRow([{ id: 'i1', original: 10, withdrawn: 10 }], { state: WithdrawalState.COMPLETED });
      const error = await business.remove('wo-1', 'acc-1').catch((e) => e);
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'WITHDRAWAL_ORDER_COMPLETED' }));
      expect(orders.lockOrder).toHaveBeenCalledWith('wo-1', tx);
      expect(stock.reserveWithin).not.toHaveBeenCalled();
      expect(orders.delete).not.toHaveBeenCalled();
    });

    it('the reservation of a scheduled labor is a 409 WITHDRAWAL_ORDER_OF_ACTIVITY (managed from the labor)', async () => {
      orders.isActivityReservation.mockResolvedValue(true);
      const error = await business.remove('wo-1', 'acc-1').catch((e) => e);
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'WITHDRAWAL_ORDER_OF_ACTIVITY' }));
      expect(orders.isActivityReservation).toHaveBeenCalledWith('wo-1', tx);
      expect(orders.delete).not.toHaveBeenCalled();
    });

    it('the labor itself still deletes its order (removeWithin has no such guard)', async () => {
      orders.isActivityReservation.mockResolvedValue(true);
      await business.removeWithin(tx as any, 'acc-1', 'wo-1');
      expect(orders.delete).toHaveBeenCalled();
    });
  });

  describe('completeWithin (the execution of its labor, KAN-76)', () => {
    it('releases what was pending, records it as withdrawn without a movement and completes the order', async () => {
      const order = orderRow([{ id: 'i1', original: 10, withdrawn: 4 }, { id: 'i2', original: 5, withdrawn: 5 }]);
      const date = new Date('2026-11-03T00:00:00.000Z');
      await business.completeWithin(tx as any, 'acc-1', order as any, 'u-1', date);

      expect(stock.reserveWithin).toHaveBeenCalledWith(tx, 'acc-1', [{ key: stockKey({ location: 'A' }), delta: -6 }]);
      expect(stock.moveWithin).not.toHaveBeenCalled();
      expect(orders.setWithdrawn).toHaveBeenCalledTimes(1);
      expect(orders.setWithdrawn.mock.calls[0][0]).toBe('i1');
      expect(orders.setWithdrawn.mock.calls[0][1].toNumber()).toBe(10);
      expect(orders.insertWithdrawals).toHaveBeenCalledWith([{ itemId: 'i1', amount: D(6), withdrawalDate: date, userId: 'u-1' }], tx);
      expect(orders.setState).toHaveBeenCalledWith('wo-1', WithdrawalState.COMPLETED, tx);
    });

    it('everything withdrawn already: only the state', async () => {
      await business.completeWithin(tx as any, 'acc-1', orderRow([{ id: 'i1', original: 10, withdrawn: 10 }]) as any, null, new Date());
      expect(stock.reserveWithin).not.toHaveBeenCalled();
      expect(orders.insertWithdrawals).not.toHaveBeenCalled();
      expect(orders.setState).toHaveBeenCalledWith('wo-1', WithdrawalState.COMPLETED, tx);
    });
  });
});
