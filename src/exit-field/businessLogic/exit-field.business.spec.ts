import { InOutDirection, StockItemType } from '@prisma/client';
import { encodeResponse, requestHash } from '../../common/idempotency/idempotency';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { EXIT_FIELD_SOURCE, ExitFieldBusiness } from './exit-field.business';

const tx = { tx: true };

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse().code,
  );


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

describe('ExitFieldBusiness.create', () => {
  let exits: Record<string, jest.Mock>;
  let stock: { moveWithin: jest.Mock };
  let stocks: Record<string, jest.Mock>;
  let business: ExitFieldBusiness;

  beforeEach(() => {
    exits = {
      campaignOf: jest.fn().mockResolvedValue({ id: 'c1', zafras: ['2026'] }),
      vehiclesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      socialEntitiesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      create: jest.fn(async (data) => ({ id: 'ef-1', ...data })),
    };
    stock = { moveWithin: jest.fn() };
    stocks = {
      movementTypeByName: jest.fn().mockResolvedValue({ id: 'mvt-exit' }),
      fieldOf: jest.fn().mockResolvedValue({ id: 'f1' }),
      lotOf: jest.fn().mockResolvedValue({ id: 'l1', fieldId: 'f1' }),
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new ExitFieldBusiness(prisma as any, exits as any, stock as any, stocks as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      creationDate: '2026-12-01',
      campaignId: 'c1',
      zafra: '2026',
      fieldId: 'f1',
      lotId: 'l1',
      cropId: 'crop-1',
      depositId: 'd1',
      vehicleId: 'v1',
      truckTrailerId: 'v2',
      transportId: 'se-1',
      truckerId: 'se-2',
      ticket: 'T-55',
      grossWeight: 30000,
      tareWeight: 12000,
      humidityPercentage: 2,
      ...over,
    }) as any;

  it('writes the exit and its outflow of the net weight in the same transaction', async () => {
    await business.create('acc-1', 'u1', dto());

    expect(exits.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-1', zafra: '2026', cropId: 'crop-1', userId: 'u1' }),
      tx,
    );
    const data = exits.create.mock.calls[0][0];
    expect(data.netWeight.toNumber()).toBe(18000);
    expect(data.kgNet.toNumber()).toBe(17640);

    const [usedTx, account, user, changes, info] = stock.moveWithin.mock.calls[0];
    expect(usedTx).toBe(tx);
    expect([account, user]).toEqual(['acc-1', 'u1']);
    expect(changes).toEqual([
      expect.objectContaining({
        direction: InOutDirection.OUT,
        amount: 18000,
        unitMeasurement: 'kg',
        fieldId: 'f1',
        lotId: 'l1',
        key: expect.objectContaining({
          itemType: StockItemType.CROP,
          cropId: 'crop-1',
          campaignId: 'c1',
          zafra: '2026',
          depositId: 'd1',
          location: '',
        }),
      }),
    ]);
    expect(info).toEqual(
      expect.objectContaining({
        movementTypeId: 'mvt-exit',
        operationDate: '2026-12-01',
        voucher: 'T-55',
        sourceType: EXIT_FIELD_SOURCE,
        sourceId: 'ef-1',
      }),
    );
  });

  it('Idempotency-Key: a repeat of the same exit returns the first one and takes no grain out again', async () => {
    const request = { key: 'exit-1', endpoint: 'POST /exit-fields', body: dto() };
    withIdempotency(tx, { endpoint: request.endpoint, body: dto(), response: { id: 'ef-1', kgNet: 17640 } });
    const result: any = await business.create('acc-1', 'u1', dto(), request);
    expect(result).toEqual({ id: 'ef-1', kgNet: 17640 });
    expect(exits.create).not.toHaveBeenCalled();
    expect(stock.moveWithin).not.toHaveBeenCalled();
    delete (tx as any).$queryRaw;
    delete (tx as any).idempotencyKey;
  });

  it('a stock rejection propagates (the transaction rolls the exit back)', async () => {
    stock.moveWithin.mockRejectedValue(
      new BusinessException(BusinessErrorCode.INSUFFICIENT_STOCK, 'sin stock', 409),
    );
    expect(await codeOf(business.create('acc-1', 'u1', dto()))).toBe('INSUFFICIENT_STOCK');
  });

  it('a campaign of another account, or a missing zafra, writes nothing', async () => {
    exits.campaignOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', 'u1', dto()))).toBe('INVALID_REFERENCE');
    expect(await codeOf(business.create('acc-1', 'u1', dto({ zafra: '' })))).toBe('ZAFRA_REQUIRED');
    expect(exits.create).not.toHaveBeenCalled();
  });

  it('a lot outside the field, or a vehicle / third party of another account, is INVALID_REFERENCE', async () => {
    stocks.lotOf.mockResolvedValueOnce({ id: 'l1', fieldId: 'f2' });
    expect(await codeOf(business.create('acc-1', 'u1', dto()))).toBe('INVALID_REFERENCE');

    exits.vehiclesOf.mockResolvedValueOnce([{ id: 'v1' }]);
    expect(await codeOf(business.create('acc-1', 'u1', dto()))).toBe('INVALID_REFERENCE');

    exits.socialEntitiesOf.mockResolvedValueOnce([]);
    expect(await codeOf(business.create('acc-1', 'u1', dto()))).toBe('INVALID_REFERENCE');
    expect(exits.create).not.toHaveBeenCalled();
  });

  it('without field and lot the outflow carries no origin', async () => {
    await business.create('acc-1', null, dto({ fieldId: null, lotId: '' }));
    expect(stocks.fieldOf).not.toHaveBeenCalled();
    expect(stock.moveWithin.mock.calls[0][3][0]).toEqual(expect.objectContaining({ fieldId: undefined, lotId: undefined }));
  });

  it('an invalid weight fails before opening the transaction', async () => {
    expect(await codeOf(business.create('acc-1', 'u1', dto({ tareWeight: 40000 })))).toBe('INVALID_WEIGHT');
    expect(exits.campaignOf).not.toHaveBeenCalled();
  });
});
