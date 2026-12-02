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
    business = new ActivityBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, repo as any);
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
    expect(data).not.toHaveProperty('status');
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
