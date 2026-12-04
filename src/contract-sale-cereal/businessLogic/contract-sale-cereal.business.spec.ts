import { CurrencyCode, NumeratorType, Prisma } from '@prisma/client';
import { encodeResponse, requestHash } from '../../common/idempotency/idempotency';
import { NotFoundException } from '@nestjs/common';
import { ContractSaleCerealBusiness } from './contract-sale-cereal.business';

const tx = { tx: true };
const D = (n: number) => new Prisma.Decimal(n);

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

/** The deltas sent to commitCropWithin, as [campaign, zafra, crop, kg]. */
const committed = (mock: jest.Mock) =>
  (mock.mock.calls[0][2] as { campaignId: string; zafra?: string; cropId: string; deltaKg: unknown }[]).map((c) => [
    c.campaignId,
    c.zafra ?? '',
    c.cropId,
    Number(c.deltaKg),
  ]);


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

describe('ContractSaleCerealBusiness (KAN-73)', () => {
  let contracts: Record<string, jest.Mock>;
  let numerators: { takeNext: jest.Mock };
  let stock: { commitCropWithin: jest.Mock };
  let business: ContractSaleCerealBusiness;

  beforeEach(() => {
    contracts = {
      campaignOf: jest.fn(async (_acc, id: string) => ({ id, zafras: id === 'c2' ? ['2026'] : [] })),
      companyExists: jest.fn().mockResolvedValue(true),
      cropExists: jest.fn().mockResolvedValue(true),
      originDestinationExists: jest.fn().mockResolvedValue(true),
      socialEntitiesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      accountCurrency: jest.fn().mockResolvedValue({ currency: CurrencyCode.ARS }),
      create: jest.fn(async (data) => ({ id: 'csc-1', ...data })),
      lock: jest.fn().mockResolvedValue({
        id: 'csc-1',
        accountId: 'acc-1',
        campaignId: 'c1',
        zafra: '',
        cropId: 'soja',
        kg: D(1000),
        quintalQuote: D(20000),
        usdQuote: null,
        isActive: true,
      }),
      deliveredKgOf: jest.fn().mockResolvedValue(new Map()),
      deliveryDatesOf: jest.fn().mockResolvedValue([
        { id: 'd1', kg: D(400) },
        { id: 'd2', kg: D(600) },
      ]),
      update: jest.fn(async (_id, data) => ({
        id: 'csc-1',
        campaignId: data.campaignId,
        zafra: data.zafra,
        cropId: data.cropId ?? 'soja',
        kg: D(Number(data.kg ?? 1000)),
        isActive: data.isActive ?? true,
        ...data,
      })),
    };
    numerators = { takeNext: jest.fn().mockResolvedValue(7) };
    stock = { commitCropWithin: jest.fn() };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new ContractSaleCerealBusiness(prisma as any, contracts as any, numerators as any, stock as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      contractDate: '2026-12-02',
      campaignId: 'c1',
      companyId: 'co-1',
      cropId: 'soja',
      producerId: 'se-1',
      buyerId: 'se-2',
      destinationId: 'od-1',
      kg: 1000,
      quintalQuote: 20000,
      deliveryDates: [
        { deliveryDate: '2027-03-01', kg: 400 },
        { deliveryDate: '2027-04-01', kg: 600 },
      ],
      ...over,
    }) as any;

  describe('create', () => {
    it('number + contract + dates + committed kg in the same transaction', async () => {
      await business.create('acc-1', dto());

      expect(numerators.takeNext).toHaveBeenCalledWith('acc-1', NumeratorType.CEREAL_SALE_CONTRACT, tx);
      const [data, usedTx] = contracts.create.mock.calls[0];
      expect(usedTx).toBe(tx);
      expect(data).toEqual(
        expect.objectContaining({
          accountId: 'acc-1',
          contractNumber: 7,
          contractDate: new Date('2026-12-02T00:00:00.000Z'),
          zafra: '',
          currency: CurrencyCode.ARS,
          producerId: 'se-1',
        }),
      );
      expect(data.amountValue.toNumber()).toBe(200000);
      expect(data.valueUsdQuote).toBeNull();
      expect(data.deliveryDates.create).toHaveLength(2);

      expect(stock.commitCropWithin.mock.calls[0][0]).toBe(tx);
      expect(committed(stock.commitCropWithin)).toEqual([['c1', '', 'soja', 1000]]);
    });

    it('a contract born withdrawn (isActive false) commits nothing', async () => {
      await business.create('acc-1', dto({ isActive: false }));
      expect(stock.commitCropWithin).not.toHaveBeenCalled();
    });

    describe('Idempotency-Key', () => {
      const endpoint = 'POST /contract-sale-cereals';
      afterEach(() => {
        delete (tx as any).$queryRaw;
        delete (tx as any).idempotencyKey;
      });

      it('first use: claims the key in the create transaction, takes the number and commits once', async () => {
        withIdempotency(tx);
        await business.create('acc-1', dto(), { key: 'csc-k', endpoint, body: dto() });
        expect((tx as any).$queryRaw).toHaveBeenCalledTimes(1);
        expect((tx as any).idempotencyKey.update).toHaveBeenCalledTimes(1);
        expect(numerators.takeNext).toHaveBeenCalledTimes(1);
        expect(stock.commitCropWithin).toHaveBeenCalledTimes(1);
      });

      it('repeat (same key and body): the first contract back, no new number and nothing committed again', async () => {
        withIdempotency(tx, { endpoint, body: dto(), response: { id: 'csc-1', contractNumber: 7, kg: D(1000) } });
        const again: any = await business.create('acc-1', dto(), { key: 'csc-k', endpoint, body: dto() });
        expect(again.id).toBe('csc-1');
        expect(again.kg.toNumber()).toBe(1000);
        expect(numerators.takeNext).not.toHaveBeenCalled();
        expect(contracts.create).not.toHaveBeenCalled();
        expect(stock.commitCropWithin).not.toHaveBeenCalled();
      });

      it('the same key with another body is 409 IDEMPOTENCY_KEY_REUSED and nothing is written', async () => {
        withIdempotency(tx, { endpoint, body: dto(), response: { id: 'csc-1' } });
        const other = dto({ kg: 2000 });
        expect(await codeOf(business.create('acc-1', other, { key: 'csc-k', endpoint, body: other }))).toBe('IDEMPOTENCY_KEY_REUSED');
        expect(numerators.takeNext).not.toHaveBeenCalled();
        expect(stock.commitCropWithin).not.toHaveBeenCalled();
      });
    });

    it('a body currency wins over the account one', async () => {
      await business.create('acc-1', dto({ currency: CurrencyCode.USD }));
      expect(contracts.create.mock.calls[0][0].currency).toBe(CurrencyCode.USD);
    });

    it('dates above the contract kg: 400 and nothing is written (no number taken)', async () => {
      const over = dto({ deliveryDates: [{ deliveryDate: '2027-03-01', kg: 1001 }] });
      expect(await codeOf(business.create('acc-1', over))).toBe('DELIVERY_EXCEEDS_CONTRACT');
      expect(numerators.takeNext).not.toHaveBeenCalled();
      expect(contracts.create).not.toHaveBeenCalled();
    });

    it('references of another account are a 400 before taking the number', async () => {
      contracts.socialEntitiesOf.mockResolvedValue([{ id: 'se-1' }]);
      expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
      contracts.socialEntitiesOf.mockImplementation(async (_acc, ids: string[]) => ids.map((id) => ({ id })));

      contracts.companyExists.mockResolvedValue(false);
      expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
      contracts.companyExists.mockResolvedValue(true);

      contracts.campaignOf.mockResolvedValue(null);
      expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
      expect(numerators.takeNext).not.toHaveBeenCalled();
    });

    it('a zafra that is not of the campaign is a 400', async () => {
      expect(await codeOf(business.create('acc-1', dto({ campaignId: 'c2', zafra: '2030' })))).toBe('INVALID_REFERENCE');
    });

    it('a new contract cannot bring saved delivery dates', async () => {
      const withId = dto({ deliveryDates: [{ id: 'd9', deliveryDate: '2027-03-01', kg: 1 }] });
      expect(await codeOf(business.create('acc-1', withId))).toBe('VALIDATION_ERROR');
    });
  });

  describe('update', () => {
    it('same balance: only the kg difference, and the amount follows the kg', async () => {
      await business.update('csc-1', 'acc-1', { kg: 1500 } as any);

      expect(contracts.lock).toHaveBeenCalledWith('csc-1', 'acc-1', tx);
      const data = contracts.update.mock.calls[0][1];
      expect(data.amountValue.toNumber()).toBe(300000);
      expect(data.deliveryDates).toBeUndefined();
      expect(committed(stock.commitCropWithin)).toEqual([
        ['c1', '', 'soja', -1000],
        ['c1', '', 'soja', 1500],
      ]);
    });

    it('active → inactive: releases what is committed and not delivered yet (kg − delivered), in the same transaction', async () => {
      contracts.deliveredKgOf.mockResolvedValue(new Map([['csc-1', 300]]));
      await business.update('csc-1', 'acc-1', { isActive: false } as any);
      expect(contracts.update.mock.calls[0][1].isActive).toBe(false);
      expect(contracts.deliveredKgOf).toHaveBeenCalledWith(['csc-1'], tx);
      expect(committed(stock.commitCropWithin)).toEqual([['c1', '', 'soja', -700]]);
    });

    it('active → inactive with everything (or more) delivered: nothing to release', async () => {
      contracts.deliveredKgOf.mockResolvedValue(new Map([['csc-1', 1200]]));
      await business.update('csc-1', 'acc-1', { isActive: false } as any);
      expect(stock.commitCropWithin).not.toHaveBeenCalled();
    });

    it('inactive → inactive (repeat) commits nothing; inactive → active commits kg − delivered again', async () => {
      contracts.lock.mockResolvedValue({ ...(await contracts.lock()), isActive: false });
      await business.update('csc-1', 'acc-1', { isActive: false } as any);
      expect(stock.commitCropWithin).not.toHaveBeenCalled();

      contracts.deliveredKgOf.mockResolvedValue(new Map([['csc-1', 100]]));
      await business.update('csc-1', 'acc-1', { isActive: true } as any);
      expect(committed(stock.commitCropWithin)).toEqual([['c1', '', 'soja', 900]]);
    });

    it('editing an active contract does not read the delivered kg (only the difference, as before)', async () => {
      await business.update('csc-1', 'acc-1', { kg: 1500 } as any);
      expect(contracts.deliveredKgOf).not.toHaveBeenCalled();
    });

    it('another campaign and zafra: the kg move from one balance to the other', async () => {
      await business.update('csc-1', 'acc-1', { campaignId: 'c2', zafra: '2026' } as any);
      expect(committed(stock.commitCropWithin)).toEqual([
        ['c1', '', 'soja', -1000],
        ['c2', '2026', 'soja', 1000],
      ]);
    });

    it.each([
      ['campaign and zafra', { campaignId: 'c2', zafra: '2026' }],
      ['crop', { cropId: 'maiz' }],
    ])('with deliveries, another %s is a 409 CONTRACT_HAS_DELIVERIES and nothing moves', async (_, body) => {
      contracts.deliveredKgOf.mockResolvedValue(new Map([['csc-1', 300]]));
      const error = await business.update('csc-1', 'acc-1', body as any).catch((e) => e);
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toEqual(
        expect.objectContaining({ code: 'CONTRACT_HAS_DELIVERIES', details: { deliveredKg: 300 } }),
      );
      expect(contracts.deliveredKgOf).toHaveBeenCalledWith(['csc-1'], tx);
      expect(contracts.update).not.toHaveBeenCalled();
      expect(stock.commitCropWithin).not.toHaveBeenCalled();
    });

    it('with deliveries, the same campaign, zafra and crop can still be edited (kg, quotes…)', async () => {
      contracts.deliveredKgOf.mockResolvedValue(new Map([['csc-1', 300]]));
      await business.update('csc-1', 'acc-1', { campaignId: 'c1', cropId: 'soja', kg: 1200 } as any);
      expect(contracts.update).toHaveBeenCalled();
      expect(stock.commitCropWithin).toHaveBeenCalled();
    });

    it('without zafra in the body: the same campaign keeps it, another campaign goes without', async () => {
      contracts.lock.mockResolvedValue({ id: 'csc-1', accountId: 'acc-1', campaignId: 'c2', zafra: '2026', cropId: 'soja', kg: D(1000), quintalQuote: null, usdQuote: null });
      await business.update('csc-1', 'acc-1', { campaignId: 'c2', kg: 1000 } as any);
      expect(contracts.update.mock.calls[0][1].zafra).toBe('2026');
      await business.update('csc-1', 'acc-1', { campaignId: 'c1' } as any);
      expect(contracts.update.mock.calls[1][1].zafra).toBe('');
    });

    it('the dates: kept by id, new ones added, missing ones deleted', async () => {
      await business.update('csc-1', 'acc-1', {
        deliveryDates: [
          { id: 'd2', deliveryDate: '2027-05-01', kg: 600 },
          { deliveryDate: '2027-06-01', kg: 100 },
        ],
      } as any);
      const dates = contracts.update.mock.calls[0][1].deliveryDates;
      expect(dates.deleteMany).toEqual({ id: { in: ['d1'] } });
      expect(dates.update).toEqual([
        { where: { id: 'd2' }, data: { deliveryDate: new Date('2027-05-01T00:00:00.000Z'), kg: D(600) } },
      ]);
      expect(dates.create).toHaveLength(1);
    });

    it('lowering the kg below the saved dates is a 400 and nothing changes', async () => {
      expect(await codeOf(business.update('csc-1', 'acc-1', { kg: 999 } as any))).toBe('DELIVERY_EXCEEDS_CONTRACT');
      expect(contracts.update).not.toHaveBeenCalled();
      expect(stock.commitCropWithin).not.toHaveBeenCalled();
    });

    it('another account (or missing): 404', async () => {
      contracts.lock.mockResolvedValue(null);
      await expect(business.update('csc-1', 'acc-2', { kg: 1 } as any)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
