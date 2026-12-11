import { NotFoundException } from '@nestjs/common';
import { ActivityStatus, ActivityType, CampaignState, Prisma } from '@prisma/client';
import { ActivityBusiness } from './activity.business';

const tx = { tx: true };
const D = (n: number) => new Prisma.Decimal(n);
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

describe('ActivityBusiness (KAN-76)', () => {
  let repo: Record<string, jest.Mock>;
  let business: ActivityBusiness;
  let cycles: Record<string, jest.Mock>;
  let orders: Record<string, jest.Mock>;
  const openCycle = { id: 'cy-1', accountId: 'acc-1', campaignName: '26/27', campaignState: CampaignState.ACTIVE };

  beforeEach(() => {
    const found = (_acc: string, ids: string[]) => Promise.resolve(ids.map((id) => ({ id })));
    repo = {
      lockCycle: jest.fn().mockResolvedValue(openCycle),
      othersOfCycle: jest.fn().mockResolvedValue([]),
      socialEntitiesOf: jest.fn(found),
      inputsOf: jest.fn(found),
      depositsOf: jest.fn(found),
      laborServicesOf: jest.fn(found),
      vehiclesOf: jest.fn(found),
      create: jest.fn(async (data) => ({ id: 'a-1', ...data })),
      lock: jest.fn().mockResolvedValue({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.PLANNED, type: ActivityType.APPLICATION, hectares: D(40) }),
      update: jest.fn(async (id, data) => ({
        id,
        totalCost: D(0),
        ...data,
        supplies: [{ totalCost: D(800) }],
        services: [{ totalCost: D(500) }],
      })),
      deleteSowing: jest.fn(),
      remove: jest.fn(),
    };
    cycles = { findOrCreateWithin: jest.fn().mockResolvedValue('cy-key') };
    orders = { lockedOrder: jest.fn().mockResolvedValue(null), createWithin: jest.fn(), removeWithin: jest.fn() };
    business = new ActivityBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, repo as any, cycles as any, orders as any, {} as any, {} as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      cycleId: 'cy-1',
      type: ActivityType.SOWING,
      date: '2026-11-01',
      hectares: 40,
      contractorId: 'se-1',
      comment: ' Siembra ',
      sowing: { targetDensity: 300000, sowingType: ' directa ' },
      supplies: [{ inputId: 'in-1', dosePerHa: 2, unitPrice: 10, depositId: 'dep-1' }],
      services: [{ laborServiceId: 'ls-1', units: 40, unitPrice: 12.5, contractorId: 'se-2' }],
      vehicles: [{ vehicleId: 'v-1' }],
      ...over,
    }) as any;

  it('create: PLANNED in its cycle, totals of the back, sowing detail, texts trimmed', async () => {
    await business.create('acc-1', dto());
    expect(repo.lockCycle).toHaveBeenCalledWith('cy-1', 'acc-1', tx);
    const data = repo.create.mock.calls[0][0];
    expect(data).toMatchObject({ accountId: 'acc-1', cycleId: 'cy-1', type: 'SOWING', comment: 'Siembra', date: new Date('2026-11-01T00:00:00.000Z') });
    expect(data.status).toBe('PLANNED');
    expect(data.inPlan).toBe(true);
    expect(orders.createWithin).not.toHaveBeenCalled();
    expect(data.totalCost.toNumber()).toBe(1300);
    expect(data.supplies.create[0]).toMatchObject({ position: 0, inputId: 'in-1', depositId: 'dep-1' });
    expect(data.supplies.create[0].totalQuantity.toNumber()).toBe(80);
    expect(data.services.create[0].totalCost.toNumber()).toBe(500);
    expect(data.sowing.create).toMatchObject({ targetDensity: 300000, sowingType: 'directa' });
    expect(repo.socialEntitiesOf).toHaveBeenCalledWith('acc-1', ['se-1', 'se-2'], tx);
  });

  it('create: a sowing detail only goes with SOWING; references of another account are 400', async () => {
    await business.create('acc-1', dto({ type: ActivityType.APPLICATION }));
    expect(repo.create.mock.calls[0][0]).not.toHaveProperty('sowing');
    for (const mock of ['socialEntitiesOf', 'inputsOf', 'depositsOf', 'laborServicesOf', 'vehiclesOf']) {
      repo[mock].mockResolvedValueOnce([]);
      expect([mock, await codeOf(business.create('acc-1', dto()))]).toEqual([mock, 'INVALID_REFERENCE']);
    }
    repo.lockCycle.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
  });

  it('create: closed campaign is 409 and a second harvest in the cycle too', async () => {
    repo.lockCycle.mockResolvedValueOnce({ ...openCycle, campaignState: CampaignState.CLOSED });
    expect(await codeOf(business.create('acc-1', dto()))).toBe('CAMPAIGN_CLOSED');
    repo.othersOfCycle.mockResolvedValueOnce([{ type: ActivityType.HARVEST }]);
    expect(await codeOf(business.create('acc-1', dto({ type: ActivityType.HARVEST })))).toBe('CYCLE_ALREADY_HAS_HARVEST');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('update: locks labor then cycle, replaces the lines that come and recomputes the total from the stored ones', async () => {
    const result: any = await business.update('a-1', 'acc-1', { supplies: [{ inputId: 'in-2', dosePerHa: 1, unitPrice: 20 }] } as any);
    expect(repo.lock).toHaveBeenCalledWith('a-1', 'acc-1', tx);
    expect(repo.lockCycle).toHaveBeenCalledWith('cy-1', undefined, tx);
    const data = repo.update.mock.calls[0][1];
    expect(data.supplies.deleteMany).toEqual({});
    expect(data.supplies.create[0].totalQuantity.toNumber()).toBe(40); // dose × stored hectares
    expect(data).not.toHaveProperty('services');
    // the not-SOWING labor loses any sowing detail
    expect(repo.deleteSowing).toHaveBeenCalledWith('a-1', tx);
    expect(repo.update.mock.calls[1][1].totalCost.toNumber()).toBe(1300);
    expect(result.totalCost.toNumber()).toBe(1300);
  });

  it('update / remove: an executed labor is 409, another account 404; turning into harvest checks the cycle', async () => {
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.EXECUTED, type: ActivityType.SOWING, hectares: null });
    expect(await codeOf(business.update('a-1', 'acc-1', {} as any))).toBe('ACTIVITY_EXECUTED');
    repo.lock.mockResolvedValueOnce({ id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.EXECUTED, type: ActivityType.SOWING, hectares: null });
    expect(await codeOf(business.remove('a-1', 'acc-1'))).toBe('ACTIVITY_EXECUTED');
    repo.lock.mockResolvedValueOnce(null);
    await expect(business.update('a-1', 'acc-2', {} as any)).rejects.toBeInstanceOf(NotFoundException);
    repo.othersOfCycle.mockResolvedValueOnce([{ type: ActivityType.HARVEST }]);
    expect(await codeOf(business.update('a-1', 'acc-1', { type: ActivityType.HARVEST } as any))).toBe('CYCLE_ALREADY_HAS_HARVEST');
    expect(repo.othersOfCycle).toHaveBeenLastCalledWith('cy-1', 'a-1', tx);
    await business.remove('a-1', 'acc-1');
    expect(repo.remove).toHaveBeenCalledWith('a-1', tx);
  });
});

describe('ActivityBusiness — lot agenda: cycle by keys and reservation (KAN-76 phase 2)', () => {
  let repo: Record<string, jest.Mock>;
  let cycles: Record<string, jest.Mock>;
  let orders: Record<string, jest.Mock>;
  let business: ActivityBusiness;
  const openCycle = { id: 'cy-1', accountId: 'acc-1', campaignName: '26/27', campaignState: CampaignState.ACTIVE };
  const context = { campaignId: 'camp-1', zafra: '', crop: { id: 'crop-1', descriptionES: 'Soja' }, lot: { field: { name: 'La Loma' } } };
  const supply = (over: Record<string, unknown> = {}) => ({ inputId: 'in-1', depositId: 'dep-1', location: null, lotNumber: null, totalQuantity: 80, totalCost: 0, ...over });
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'a-1',
    cycleId: 'cy-1',
    type: ActivityType.APPLICATION,
    status: ActivityStatus.SCHEDULED,
    contractorId: 'se-1',
    totalCost: D(0),
    supplies: [supply(), supply({ inputId: 'in-2', totalQuantity: 10 }), supply({ totalQuantity: 20 }), supply({ inputId: 'in-3', depositId: null })],
    services: [],
    ...over,
  });
  const storedOrder = (over: Record<string, unknown> = {}) => ({
    id: 'wo-1',
    orderNumber: 7,
    campaignId: 'camp-1',
    zafra: null,
    contractorId: 'se-1',
    items: [
      { inputId: 'in-1', depositId: 'dep-1', location: '', nroLot: '', originalAmount: D(100), withdrawnAmount: D(0) },
      { inputId: 'in-2', depositId: 'dep-1', location: '', nroLot: '', originalAmount: D(10), withdrawnAmount: D(0) },
    ],
    ...over,
  });
  const locked = (over: Record<string, unknown> = {}) => ({
    id: 'a-1', accountId: 'acc-1', cycleId: 'cy-1', status: ActivityStatus.SCHEDULED, type: ActivityType.APPLICATION, hectares: D(40), withdrawalOrderId: 'wo-1', ...over,
  });

  beforeEach(() => {
    const found = (_acc: string, ids: string[]) => Promise.resolve(ids.map((id) => ({ id })));
    repo = {
      lockCycle: jest.fn(async (id: string) => ({ ...openCycle, id })),
      othersOfCycle: jest.fn().mockResolvedValue([]),
      socialEntitiesOf: jest.fn(found),
      inputsOf: jest.fn(found),
      depositsOf: jest.fn(found),
      laborServicesOf: jest.fn(found),
      vehiclesOf: jest.fn(found),
      orderContextOf: jest.fn().mockResolvedValue(context),
      create: jest.fn(async () => row()),
      lock: jest.fn().mockResolvedValue(locked()),
      update: jest.fn(async (_id, data) => row(data)),
      deleteSowing: jest.fn(),
      remove: jest.fn(),
    };
    cycles = { findOrCreateWithin: jest.fn().mockResolvedValue('cy-key') };
    orders = {
      lockedOrder: jest.fn().mockResolvedValue(storedOrder()),
      createWithin: jest.fn().mockResolvedValue({ id: 'wo-2' }),
      removeWithin: jest.fn(),
    };
    business = new ActivityBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, repo as any, cycles as any, orders as any, {} as any, {} as any);
  });

  const body = (over: Record<string, unknown> = {}) =>
    ({ type: ActivityType.APPLICATION, date: '2026-11-01', status: 'SCHEDULED', contractorId: 'se-1', ...over }) as any;

  it('create from the agenda: the cycle by its keys (found or created by the cycles business), exactly one way', async () => {
    const key = { campaignId: 'camp-1', lotId: 'lot-1', zafra: '', cropId: 'crop-1' };
    await business.create('acc-1', body({ cycle: key }));
    expect(cycles.findOrCreateWithin).toHaveBeenCalledWith(tx, 'acc-1', key, new Date('2026-11-01T00:00:00.000Z'));
    expect(repo.lockCycle).toHaveBeenCalledWith('cy-key', 'acc-1', tx);
    expect(repo.create.mock.calls[0][0]).toMatchObject({ cycleId: 'cy-key', status: 'SCHEDULED', inPlan: false });
    expect(await codeOf(business.create('acc-1', body({ cycleId: 'cy-1', cycle: key })))).toBe('VALIDATION_ERROR');
    expect(await codeOf(business.create('acc-1', body()))).toBe('VALIDATION_ERROR');
  });

  it('create SCHEDULED: one withdrawal order per labor, one line per input + deposit (repeated add up), without deposit nothing', async () => {
    orders.lockedOrder.mockResolvedValue(null);
    const result: any = await business.create('acc-1', body({ cycleId: 'cy-1' }));
    expect(orders.createWithin).toHaveBeenCalledTimes(1);
    const [, account, order] = orders.createWithin.mock.calls[0];
    expect(account).toBe('acc-1');
    expect(order).toMatchObject({
      orderType: 'AUTOMATIC', campaignId: 'camp-1', zafra: null, contractorId: 'se-1', withdrawId: 'se-1', fieldName: 'La Loma',
      reason: 'Reserva de stock', labor: 'aplicacion', cropData: context.crop,
    });
    expect(order.items).toEqual([
      { inputId: 'in-1', depositId: 'dep-1', location: '', nroLot: '', originalAmount: 100 },
      { inputId: 'in-2', depositId: 'dep-1', location: '', nroLot: '', originalAmount: 10 },
    ]);
    expect(repo.update).toHaveBeenLastCalledWith('a-1', { withdrawalOrderId: 'wo-2' }, tx);
    expect(result.withdrawalOrderId).toBe('wo-2');
  });

  it('create PLANNED reserves nothing', async () => {
    repo.create.mockResolvedValueOnce(row({ status: ActivityStatus.PLANNED }));
    await business.create('acc-1', body({ cycleId: 'cy-1', status: undefined }));
    expect(repo.create.mock.calls[0][0].status).toBe('PLANNED');
    expect(orders.createWithin).not.toHaveBeenCalled();
    expect(repo.orderContextOf).not.toHaveBeenCalled();
  });

  it('update: the order stays (same number) while it asks for the same; another quantity re-does it', async () => {
    await business.update('a-1', 'acc-1', { comment: 'x' } as any);
    expect(orders.lockedOrder).toHaveBeenCalledWith(tx, 'acc-1', 'wo-1');
    expect(orders.removeWithin).not.toHaveBeenCalled();
    expect(orders.createWithin).not.toHaveBeenCalled();

    orders.lockedOrder.mockResolvedValueOnce(storedOrder({ items: [storedOrder().items[0]] }));
    await business.update('a-1', 'acc-1', { comment: 'x' } as any);
    expect(orders.removeWithin).toHaveBeenCalledWith(tx, 'acc-1', 'wo-1');
    expect(orders.createWithin).toHaveBeenCalledTimes(1);

    orders.lockedOrder.mockResolvedValueOnce(storedOrder({ contractorId: 'se-9' }));
    await business.update('a-1', 'acc-1', { comment: 'x' } as any);
    expect(orders.createWithin).toHaveBeenCalledTimes(2);
  });

  it('update to PLANNED releases the reservation; an order with withdrawals blocks the change (409)', async () => {
    repo.update.mockImplementation(async (_id, data) => row({ status: ActivityStatus.PLANNED, ...data }));
    const result: any = await business.update('a-1', 'acc-1', { status: 'PLANNED' } as any);
    expect(repo.update.mock.calls[0][1].status).toBe('PLANNED');
    expect(orders.removeWithin).toHaveBeenCalledWith(tx, 'acc-1', 'wo-1');
    expect(orders.createWithin).not.toHaveBeenCalled();
    expect(result.withdrawalOrderId).toBeNull();

    const started = storedOrder();
    started.items[0].withdrawnAmount = D(5);
    orders.lockedOrder.mockResolvedValueOnce(started);
    expect(await codeOf(business.update('a-1', 'acc-1', { status: 'PLANNED' } as any))).toBe('ACTIVITY_ORDER_STARTED');
  });

  it('update moving to another cycle: target locked and open, single harvest checked there', async () => {
    await business.update('a-1', 'acc-1', { cycleId: 'cy-2' } as any);
    expect(repo.lockCycle).toHaveBeenNthCalledWith(1, 'cy-1', undefined, tx);
    expect(repo.lockCycle).toHaveBeenNthCalledWith(2, 'cy-2', 'acc-1', tx);
    expect(repo.othersOfCycle).toHaveBeenCalledWith('cy-2', 'a-1', tx);
    expect(repo.update.mock.calls[0][1].cycleId).toBe('cy-2');

    repo.lockCycle.mockImplementation(async (id: string) => (id === 'cy-3' ? { ...openCycle, id, campaignState: CampaignState.CLOSED } : { ...openCycle, id }));
    expect(await codeOf(business.update('a-1', 'acc-1', { cycleId: 'cy-3' } as any))).toBe('CAMPAIGN_CLOSED');
    repo.lockCycle.mockResolvedValueOnce({ ...openCycle }).mockResolvedValueOnce(null);
    expect(await codeOf(business.update('a-1', 'acc-1', { cycleId: 'cy-x' } as any))).toBe('INVALID_REFERENCE');
  });

  it('remove: the order goes with the labor (releasing the reservation); with withdrawals it stays (409)', async () => {
    await business.remove('a-1', 'acc-1');
    expect(orders.removeWithin).toHaveBeenCalledWith(tx, 'acc-1', 'wo-1');
    expect(repo.remove).toHaveBeenCalledWith('a-1', tx);

    const started = storedOrder();
    started.items[1].withdrawnAmount = D(10);
    orders.lockedOrder.mockResolvedValueOnce(started);
    repo.remove.mockClear();
    expect(await codeOf(business.remove('a-1', 'acc-1'))).toBe('ACTIVITY_ORDER_STARTED');
    expect(repo.remove).not.toHaveBeenCalled();

    // An order already deleted from the orders screen (SET NULL raced): nothing to release.
    orders.lockedOrder.mockResolvedValueOnce(null);
    await business.remove('a-1', 'acc-1');
    expect(repo.remove).toHaveBeenCalled();
  });

  it('update PLANNED → SCHEDULED (scheduling a plan labor): reserves with one new order; stays in the plan', async () => {
    repo.lock.mockResolvedValueOnce(locked({ status: ActivityStatus.PLANNED, withdrawalOrderId: null }));
    const result: any = await business.update('a-1', 'acc-1', { status: 'SCHEDULED' } as any);
    expect(repo.update.mock.calls[0][1].status).toBe('SCHEDULED');
    expect(repo.update.mock.calls[0][1]).not.toHaveProperty('inPlan');
    expect(orders.lockedOrder).not.toHaveBeenCalled();
    expect(orders.removeWithin).not.toHaveBeenCalled();
    expect(orders.createWithin).toHaveBeenCalledTimes(1);
    expect(result.withdrawalOrderId).toBe('wo-2');
  });

  it('update SCHEDULED → SCHEDULED twice with the same body (retry): the order is kept, nothing reserved again', async () => {
    await business.update('a-1', 'acc-1', { status: 'SCHEDULED' } as any);
    await business.update('a-1', 'acc-1', { status: 'SCHEDULED' } as any);
    expect(orders.removeWithin).not.toHaveBeenCalled();
    expect(orders.createWithin).not.toHaveBeenCalled();
  });

  it('remove a PLANNED labor: no order to release, just the labor', async () => {
    repo.lock.mockResolvedValueOnce(locked({ status: ActivityStatus.PLANNED, withdrawalOrderId: null }));
    await business.remove('a-1', 'acc-1');
    expect(orders.lockedOrder).not.toHaveBeenCalled();
    expect(orders.removeWithin).not.toHaveBeenCalled();
    expect(repo.remove).toHaveBeenCalledWith('a-1', tx);
  });

  it('a SCHEDULED labor of a closed campaign cannot be removed nor unscheduled (409): hence the campaign does not close with it', async () => {
    repo.lockCycle.mockResolvedValue({ ...openCycle, campaignState: CampaignState.CLOSED });
    expect(await codeOf(business.remove('a-1', 'acc-1'))).toBe('CAMPAIGN_CLOSED');
    expect(await codeOf(business.update('a-1', 'acc-1', { status: 'PLANNED' } as any))).toBe('CAMPAIGN_CLOSED');
    expect(orders.removeWithin).not.toHaveBeenCalled();
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('another account: update and remove are 404 before touching the order', async () => {
    repo.lock.mockResolvedValue(null);
    await expect(business.update('a-1', 'acc-2', { status: 'PLANNED' } as any)).rejects.toBeInstanceOf(NotFoundException);
    await expect(business.remove('a-1', 'acc-2')).rejects.toBeInstanceOf(NotFoundException);
    expect(orders.lockedOrder).not.toHaveBeenCalled();
  });
});
