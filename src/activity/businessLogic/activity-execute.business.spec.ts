import { NotFoundException } from '@nestjs/common';
import { encodeResponse, requestHash } from '../../common/idempotency/idempotency';
import { ActivityStatus, ActivityType, CampaignState, InOutDirection, Prisma, StockItemType, WithdrawalState } from '@prisma/client';
import { ActivityBusiness, EXECUTION_SOURCE, HARVEST_SOURCE } from './activity.business';

const tx = { tx: true };
const D = (n: number) => new Prisma.Decimal(n);
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

/** A scheduled labor as the repository reads it. */
const stored = (over: Record<string, unknown> = {}) => ({
  id: 'a-1',
  accountId: 'acc-1',
  cycleId: 'cy-1',
  type: ActivityType.APPLICATION,
  status: ActivityStatus.SCHEDULED,
  hectares: D(40),
  contractorId: 'se-1',
  engineerId: null,
  supplies: [
    { inputId: 'in-1', dosePerHa: D(2), totalQuantity: D(80), unitPrice: D(5), depositId: 'dep-1', location: 'A', lotNumber: null },
  ],
  services: [{ laborServiceId: 'ls-1', description: null, contractorId: null, units: D(40), unitPrice: D(10), comment: null }],
  vehicles: [{ vehicleId: 'v-1', hours: null }],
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

describe('ActivityBusiness.execute (KAN-76 phase 3)', () => {
  let repo: Record<string, jest.Mock>;
  let orders: Record<string, jest.Mock>;
  let stock: Record<string, jest.Mock>;
  let business: ActivityBusiness;
  const order = (withdrawn = 0) => ({
    id: 'wo-1',
    orderNumber: 7,
    state: withdrawn ? WithdrawalState.PARTIAL : WithdrawalState.PENDING,
    campaignId: 'camp-1',
    items: [{ id: 'it-1', inputId: 'in-1', depositId: 'dep-1', location: 'A', nroLot: '', originalAmount: D(80), withdrawnAmount: D(withdrawn) }],
  });

  beforeEach(() => {
    const found = (_acc: string, ids: string[]) => Promise.resolve(ids.map((id) => ({ id })));
    repo = {
      lock: jest.fn().mockResolvedValue({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.APPLICATION, withdrawalOrderId: 'wo-1' }),
      lockCycle: jest.fn().mockResolvedValue({ id: 'cy-1', accountId: 'acc-1', campaignName: '26/27', campaignState: CampaignState.ACTIVE }),
      findOne: jest.fn().mockResolvedValue(stored()),
      executionContextOf: jest.fn().mockResolvedValue({ campaignId: 'camp-1', zafra: 'gruesa', cropId: 'crop-soy', lotId: 'lot-1', lot: { fieldId: 'f-1' } }),
      socialEntitiesOf: jest.fn(found),
      inputsOf: jest.fn(found),
      depositsOf: jest.fn(found),
      laborServicesOf: jest.fn(found),
      vehiclesOf: jest.fn(found),
      movementTypeByName: jest.fn().mockResolvedValue({ id: 'mvt-labor' }),
      createExecution: jest.fn().mockResolvedValue({ id: 'ex-1' }),
      inputUnitsOf: jest.fn().mockResolvedValue([{ id: 'in-1', unitMeasurement: 'lt' }]),
      update: jest.fn(async (id, data) => ({ id, ...data })),
    };
    orders = {
      lockedOrder: jest.fn().mockResolvedValue(order()),
      completeWithin: jest.fn(),
      stockKeyFor: jest.fn(async (_acc, campaignId, place) => ({ ...place, campaignId, itemType: StockItemType.SUPPLY })),
    };
    stock = { moveWithin: jest.fn() };
    business = new ActivityBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, repo as any, {} as any, orders as any, stock as any, {} as any);
  });

  const created = () => repo.createExecution.mock.calls[0][0];

  it('quick confirmation: the scheduled lines, the order completed, one "Labores" outflow and EXECUTED', async () => {
    await business.execute('a-1', 'acc-1', 'u-1', { date: '2026-11-03', quick: true });

    expect(orders.completeWithin).toHaveBeenCalledWith(tx, 'acc-1', expect.objectContaining({ id: 'wo-1' }), 'u-1', new Date('2026-11-03T00:00:00.000Z'));
    expect(created()).toMatchObject({
      activityId: 'a-1',
      hectares: 40,
      contractorId: 'se-1',
      quick: true,
      userId: 'u-1',
      harvestKg: null,
      vehicles: { create: [{ position: 0, vehicleId: 'v-1', hours: null }] },
    });
    // 80 × 5 + 40 × 10
    expect(created().totalCost.toNumber()).toBe(800);
    expect(created().supplies.create[0]).toMatchObject({ inputId: 'in-1', depositId: 'dep-1', location: 'A' });
    expect(created().supplies.create[0].stockAmount.toNumber()).toBe(80);

    const [, account, user, changes, info] = stock.moveWithin.mock.calls[0];
    expect([account, user]).toEqual(['acc-1', 'u-1']);
    expect(changes).toEqual([
      expect.objectContaining({ direction: InOutDirection.OUT, amount: 80, unitMeasurement: 'lt', fieldId: 'f-1', lotId: 'lot-1', key: expect.objectContaining({ campaignId: 'camp-1', depositId: 'dep-1', location: 'A' }) }),
    ]);
    expect(info).toMatchObject({ movementTypeId: 'mvt-labor', operationDate: '2026-11-03', sourceType: EXECUTION_SOURCE, sourceId: 'ex-1' });
    expect(repo.update).toHaveBeenCalledWith('a-1', { status: ActivityStatus.EXECUTED }, tx);
  });

  it('what the order already withdrew is not taken out again (only the rest)', async () => {
    orders.lockedOrder.mockResolvedValueOnce(order(50));
    await business.execute('a-1', 'acc-1', 'u-1', {
      date: '2026-11-03',
      supplies: [{ inputId: 'in-1', dosePerHa: 2.5, depositId: 'dep-1', location: 'A' }],
    });
    // 2.5 × 40 = 100 used, 50 withdrawn already → 50 out.
    expect(created().supplies.create[0].totalQuantity.toNumber()).toBe(100);
    expect(created().supplies.create[0].stockAmount.toNumber()).toBe(50);
    expect(stock.moveWithin.mock.calls[0][3][0].amount).toBe(50);
  });

  it('everything withdrawn already: no outflow; a completed order is not completed again', async () => {
    orders.lockedOrder.mockResolvedValueOnce({ ...order(80), state: WithdrawalState.COMPLETED });
    await business.execute('a-1', 'acc-1', 'u-1', { date: '2026-11-03' });
    expect(orders.completeWithin).not.toHaveBeenCalled();
    expect(stock.moveWithin).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('a-1', { status: ActivityStatus.EXECUTED }, tx);
  });

  it('a harvest brings the grain in: yield × ha × 1000 kg in the cycle campaign + zafra + crop and the chosen deposit', async () => {
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.HARVEST, withdrawalOrderId: null });
    repo.findOne.mockResolvedValueOnce(stored({ type: ActivityType.HARVEST, supplies: [], services: [], vehicles: [] }));
    await business.execute('a-1', 'acc-1', 'u-1', { date: '2027-04-10', harvestYield: 3.5, harvestMoisture: 14, harvestDepositId: 'silo-1' });

    expect(created()).toMatchObject({ harvestYield: 3.5, harvestMoisture: 14, harvestDepositId: 'silo-1' });
    expect(created().harvestKg.toNumber()).toBe(140000);
    expect(stock.moveWithin).toHaveBeenCalledTimes(1);
    const [, , , [change], info] = stock.moveWithin.mock.calls[0];
    expect(change).toMatchObject({
      direction: InOutDirection.IN,
      amount: 140000,
      unitMeasurement: 'kg',
      fieldId: 'f-1',
      lotId: 'lot-1',
      key: { itemType: StockItemType.CROP, cropId: 'crop-soy', campaignId: 'camp-1', zafra: 'gruesa', depositId: 'silo-1', location: '', nroLot: '' },
    });
    expect(info).toMatchObject({ sourceType: HARVEST_SOURCE, sourceId: 'ex-1' });
  });

  it('a harvest without yield or deposit is 400 and writes nothing', async () => {
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.HARVEST, withdrawalOrderId: null });
    repo.findOne.mockResolvedValueOnce(stored({ type: ActivityType.HARVEST, supplies: [] }));
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2027-04-10' }))).toBe('HARVEST_DATA_REQUIRED');
    expect(repo.createExecution).not.toHaveBeenCalled();
  });

  it('a scheduled supply without deposit cannot be confirmed quickly (400)', async () => {
    repo.findOne.mockResolvedValueOnce(stored({ supplies: [{ ...stored().supplies[0], depositId: null }] }));
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2026-11-03', quick: true }))).toBe('SUPPLY_WITHOUT_DEPOSIT');
    expect(orders.completeWithin).not.toHaveBeenCalled();
  });

  it('executed → 409 ACTIVITY_EXECUTED; planned → 409 ACTIVITY_NOT_SCHEDULED; another account → 404; closed campaign → 409', async () => {
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.EXECUTED });
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2026-11-03' }))).toBe('ACTIVITY_EXECUTED');
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.PLANNED });
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2026-11-03' }))).toBe('ACTIVITY_NOT_SCHEDULED');
    repo.lock.mockResolvedValueOnce(null);
    await expect(business.execute('a-1', 'acc-2', null, { date: '2026-11-03' })).rejects.toBeInstanceOf(NotFoundException);
    repo.lockCycle.mockResolvedValueOnce({ id: 'cy-1', accountId: 'acc-1', campaignName: '25/26', campaignState: CampaignState.CLOSED });
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2026-11-03' }))).toBe('CAMPAIGN_CLOSED');
    expect(repo.createExecution).not.toHaveBeenCalled();
  });

  it('executing twice (double click, retry, two tabs): the second sees EXECUTED under the lock and moves no stock', async () => {
    repo.lock
      .mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.APPLICATION, withdrawalOrderId: 'wo-1' })
      .mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.EXECUTED, type: ActivityType.APPLICATION, withdrawalOrderId: 'wo-1' });
    await business.execute('a-1', 'acc-1', 'u-1', { date: '2026-11-03', quick: true });
    expect(await codeOf(business.execute('a-1', 'acc-1', 'u-1', { date: '2026-11-04', quick: true }))).toBe('ACTIVITY_EXECUTED');
    expect(repo.createExecution).toHaveBeenCalledTimes(1);
    expect(stock.moveWithin).toHaveBeenCalledTimes(1);
    expect(orders.completeWithin).toHaveBeenCalledTimes(1);
  });

  it('Idempotency-Key: a retried execution (labor already EXECUTED) answers the first result instead of 409, and moves nothing', async () => {
    const body = { date: '2026-11-03', quick: true };
    const endpoint = 'POST /activities/a-1/execute';
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.EXECUTED, type: ActivityType.APPLICATION, withdrawalOrderId: 'wo-1' });
    withIdempotency(tx, { endpoint, body, response: { id: 'a-1', status: 'EXECUTED', totalCost: D(800) } });
    const result: any = await business.execute('a-1', undefined, 'u-1', body, { key: 'ex-1', endpoint, body });
    expect(result.status).toBe('EXECUTED');
    expect(result.totalCost.toNumber()).toBe(800);
    // The key is claimed with the labor's account (a GENERAL_ADMIN passes no account), after the lock.
    expect((tx as any).idempotencyKey.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId_key: { accountId: 'acc-1', key: 'ex-1' } } }));
    expect(repo.createExecution).not.toHaveBeenCalled();
    expect(stock.moveWithin).not.toHaveBeenCalled();
    delete (tx as any).$queryRaw;
    delete (tx as any).idempotencyKey;
  });

  it('Idempotency-Key, first use: claims the key and executes as always', async () => {
    const body = { date: '2026-11-03', quick: true };
    withIdempotency(tx);
    await business.execute('a-1', 'acc-1', 'u-1', body, { key: 'ex-2', endpoint: 'POST /activities/a-1/execute', body });
    expect(repo.createExecution).toHaveBeenCalledTimes(1);
    expect((tx as any).idempotencyKey.update).toHaveBeenCalledTimes(1);
    delete (tx as any).$queryRaw;
    delete (tx as any).idempotencyKey;
  });

  it('a failure after the order was completed (stock rejected) propagates: the transaction leaves the labor SCHEDULED', async () => {
    stock.moveWithin.mockRejectedValueOnce(new Error('INSUFFICIENT_STOCK'));
    await expect(business.execute('a-1', 'acc-1', 'u-1', { date: '2026-11-03', quick: true })).rejects.toThrow('INSUFFICIENT_STOCK');
    expect(repo.update).not.toHaveBeenCalledWith('a-1', { status: ActivityStatus.EXECUTED }, tx);
  });

  it('a labor without withdrawal order (no supplies with deposit): executes without completing any order', async () => {
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.APPLICATION, withdrawalOrderId: null });
    await business.execute('a-1', 'acc-1', null, { date: '2026-11-03', supplies: [] });
    expect(orders.lockedOrder).not.toHaveBeenCalled();
    expect(orders.completeWithin).not.toHaveBeenCalled();
    expect(stock.moveWithin).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('a-1', { status: ActivityStatus.EXECUTED }, tx);
  });

  it('references of the body are validated against the account (harvest deposit included)', async () => {
    repo.vehiclesOf.mockResolvedValueOnce([]);
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2026-11-03', vehicles: [{ vehicleId: 'v-other' }] }))).toBe('INVALID_REFERENCE');
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.HARVEST, withdrawalOrderId: null });
    repo.findOne.mockResolvedValueOnce(stored({ type: ActivityType.HARVEST, supplies: [] }));
    repo.depositsOf.mockResolvedValueOnce([]);
    expect(await codeOf(business.execute('a-1', 'acc-1', null, { date: '2027-04-10', harvestYield: 3, harvestDepositId: 'silo-other' }))).toBe(
      'INVALID_REFERENCE',
    );
    expect(repo.createExecution).not.toHaveBeenCalled();
  });
});
