import { NotFoundException } from '@nestjs/common';
import { ActivityStatus, ActivityType, CampaignState, Prisma } from '@prisma/client';
import { CropCycleBusiness } from './crop-cycle.business';

const tx = { tx: true };
const D = (n: number) => new Prisma.Decimal(n);
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

const campaign = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: id,
  state: CampaignState.ACTIVE,
  zafras: ['2026'],
  lotLayoutId: 'lay-1',
  ...over,
});
const lot = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  fieldId: 'f-1',
  layoutId: 'lay-1',
  archivedAt: null,
  hectares: 40,
  declaredHectares: null,
  ...over,
});
/** A stored labor as the copy reads it (ACTIVITY_SELECT shape). */
const storedActivity = () => ({
  id: 'a-1',
  accountId: 'acc-1',
  cycleId: 'cy-1',
  cycle: { campaignId: 'c1', zafra: '2026', lotId: 'l1', cropId: 'soja', lot: { fieldId: 'f-1' } },
  type: ActivityType.SOWING,
  status: ActivityStatus.EXECUTED,
  date: d('2026-11-01'),
  hectares: D(40),
  contractorId: 'se-1',
  engineerId: null,
  comment: null,
  estimatedYield: D(3.5),
  estimatedYieldTotal: D(140),
  estimatedHarvestPrice: null,
  fertilization: null,
  phytosanitary: null,
  temperatureMin: null,
  temperatureMax: null,
  humidityMin: null,
  humidityMax: null,
  windMin: null,
  windMax: null,
  totalCost: D(1300),
  createdAt: new Date(),
  updatedAt: new Date(),
  sowing: null,
  supplies: [
    { id: 's1', inputId: 'in-1', dosePerHa: D(2), totalQuantity: D(80), hectares: null, unitPrice: D(10), totalCost: D(800), depositId: 'dep-1', location: null, lotNumber: null },
  ],
  services: [{ id: 'v1', laborServiceId: 'ls-1', description: null, contractorId: null, units: D(40), unitPrice: D(12.5), totalCost: D(500), comment: null }],
  vehicles: [{ id: 'h1', vehicleId: 'veh-1', hours: D(5) }],
});

describe('CropCycleBusiness (KAN-76)', () => {
  let cycles: Record<string, jest.Mock>;
  let activities: Record<string, jest.Mock>;
  let business: CropCycleBusiness;

  beforeEach(() => {
    cycles = {
      campaignOf: jest.fn(async (_acc, id: string) => campaign(id)),
      lotOf: jest.fn(async (id: string) => lot(id)),
      lotsOf: jest.fn(async (ids: string[]) => ids.map((id) => lot(id, id === 'l9' ? { layoutId: 'otro' } : id === 'l2' ? { hectares: 20 } : {}))),
      cropExists: jest.fn().mockResolvedValue(true),
      lockLot: jest.fn(),
      lockCampaign: jest.fn(),
      lockActivitiesOf: jest.fn(),
      cyclesOfLot: jest.fn().mockResolvedValue([]),
      create: jest.fn(async (data) => ({ id: `new-${data.lotId}`, ...data })),
      update: jest.fn(async (id, data) => ({ id, ...data })),
      lock: jest.fn().mockResolvedValue({ id: 'cy-1', accountId: 'acc-1', campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: 'soja', startDate: d('2026-10-01'), endDate: d('2027-04-01') }),
      activitiesOf: jest.fn().mockResolvedValue([{ id: 'a-1', status: ActivityStatus.PLANNED, type: ActivityType.SOWING }]),
      remove: jest.fn(),
      cyclesByKey: jest.fn().mockResolvedValue([]),
      inputsOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      laborServicesOf: jest.fn(async (_acc, ids: string[]) => ids.map((id) => ({ id }))),
      campaignHasCycles: jest.fn().mockResolvedValue(false),
      cyclesToCopy: jest.fn().mockResolvedValue([
        { id: 'cy-1', zafra: '2026', lotId: 'l1', cropId: 'soja', startDate: d('2026-10-01'), endDate: d('2027-04-01'), activities: [storedActivity()] },
      ]),
    };
    activities = { create: jest.fn(async (data) => ({ id: 'a-new', ...data })) };
    business = new CropCycleBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, cycles as any, activities as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({ campaignId: 'c1', zafra: '2026', lotId: 'l1', cropId: 'soja', startDate: '2026-10-01', endDate: '2027-04-01', ...over }) as any;

  it('create: lot of the campaign layout, locked for the overlap check, dates as DATE', async () => {
    await business.create('acc-1', dto());
    expect(cycles.lockLot).toHaveBeenCalledWith('l1', tx);
    expect(cycles.create.mock.calls[0][0]).toEqual({
      accountId: 'acc-1', campaignId: 'c1', zafra: '2026', lotId: 'l1', cropId: 'soja', startDate: d('2026-10-01'), endDate: d('2027-04-01'),
    });
  });

  it('create: lot of another layout or archived, crop or zafra unknown are 400; overlap 409; closed 409', async () => {
    cycles.lotOf.mockResolvedValueOnce(lot('l1', { layoutId: 'otro' }));
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    cycles.lotOf.mockResolvedValueOnce(lot('l1', { archivedAt: new Date() }));
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    cycles.cropExists.mockResolvedValueOnce(false);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expect(await codeOf(business.create('acc-1', dto({ zafra: '2030' })))).toBe('INVALID_REFERENCE');
    cycles.cyclesOfLot.mockResolvedValueOnce([{ id: 'x', startDate: d('2027-03-01'), endDate: d('2027-06-01') }]);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('CYCLE_OVERLAPS');
    cycles.campaignOf.mockResolvedValueOnce(campaign('c1', { state: CampaignState.CLOSED }));
    expect(await codeOf(business.create('acc-1', dto()))).toBe('CAMPAIGN_CLOSED');
    expect(cycles.create).not.toHaveBeenCalled();
  });

  it('update: keeps what does not come and checks the overlap without itself', async () => {
    await business.update('cy-1', undefined, { endDate: '2027-05-01' } as any);
    expect(cycles.cyclesOfLot).toHaveBeenCalledWith('c1', 'l1', 'cy-1', tx);
    expect(cycles.update.mock.calls[0][1]).toEqual({ zafra: '2026', startDate: d('2026-10-01'), endDate: d('2027-05-01') });
    cycles.lock.mockResolvedValueOnce(null);
    await expect(business.update('cy-1', 'acc-2', {} as any)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remove: labors locked first; with scheduled or executed labors 409', async () => {
    await business.remove('cy-1', 'acc-1');
    expect(cycles.lockActivitiesOf).toHaveBeenCalledWith('cy-1', tx);
    expect(cycles.remove).toHaveBeenCalledWith('cy-1', tx);
    cycles.activitiesOf.mockResolvedValueOnce([{ id: 'a', status: ActivityStatus.SCHEDULED, type: ActivityType.SOWING }]);
    expect(await codeOf(business.remove('cy-1', 'acc-1'))).toBe('CYCLE_HAS_ACTIVITIES');
    expect(cycles.remove).toHaveBeenCalledTimes(1);
  });

  it('valuation: replaces the price lists, prices of the account, an item once', async () => {
    await business.setValuation('cy-1', 'acc-1', { historicalYield: 3200, alternativeRate: 1000, supplyPrices: [{ itemId: 'in-1', unitPrice: 9 }] } as any);
    expect(cycles.update.mock.calls[0][1]).toMatchObject({
      historicalYield: 3200, alternativeRate: 1000, isValued: true, alternativeCurrency: null,
      supplyPrices: { deleteMany: {}, create: [{ inputId: 'in-1', unitPrice: 9 }] },
    });
    expect(cycles.update.mock.calls[0][1]).not.toHaveProperty('servicePrices');
    expect(await codeOf(business.setValuation('cy-1', 'acc-1', { supplyPrices: [{ itemId: 'a', unitPrice: 1 }, { itemId: 'a', unitPrice: 2 }] } as any))).toBe('VALIDATION_ERROR');
    cycles.laborServicesOf.mockResolvedValueOnce([]);
    expect(await codeOf(business.setValuation('cy-1', 'acc-1', { servicePrices: [{ itemId: 'ls', unitPrice: 1 }] } as any))).toBe('INVALID_REFERENCE');
    await business.clearValuation('cy-1', 'acc-1');
    expect(cycles.update.mock.calls[1][1]).toMatchObject({ isValued: false, historicalYield: null, supplyPrices: { deleteMany: {} } });
  });

  it('valuation of a closed campaign is read-only (409) both ways; another account is 404', async () => {
    cycles.campaignOf.mockImplementation(async (_acc, id: string) => campaign(id, { state: CampaignState.CLOSED }));
    expect(await codeOf(business.setValuation('cy-1', 'acc-1', { historicalYield: 1 } as any))).toBe('CAMPAIGN_CLOSED');
    expect(await codeOf(business.clearValuation('cy-1', 'acc-1'))).toBe('CAMPAIGN_CLOSED');
    expect(cycles.update).not.toHaveBeenCalled();
    cycles.lock.mockResolvedValue(null);
    await expect(business.clearValuation('cy-1', 'acc-2')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('copy campaign: destination without plan, zafras by position, labors as PLANNED, lots outside the layout skipped', async () => {
    cycles.campaignOf.mockImplementation(async (_acc, id: string) => campaign(id, id === 'c2' ? { zafras: ['2027'] } : {}));
    const result = await business.copyCampaign('acc-1', { fromCampaignId: 'c1', toCampaignId: 'c2' });
    expect(cycles.lockCampaign).toHaveBeenCalledWith('c2', tx);
    expect(cycles.create.mock.calls[0][0]).toMatchObject({ campaignId: 'c2', zafra: '2027', lotId: 'l1', cropId: 'soja' });
    const copied = activities.create.mock.calls[0][0];
    expect(copied).toMatchObject({ cycleId: 'new-l1', type: 'SOWING', hectares: 40, inPlan: true });
    expect(copied).not.toHaveProperty('status');
    expect(copied.supplies.create[0].totalQuantity.toNumber()).toBe(80);
    expect(copied.vehicles.create[0]).toEqual({ position: 0, vehicleId: 'veh-1', hours: null });
    expect(result).toEqual({ cycles: 1, activities: 1, skippedLotIds: [] });

    cycles.campaignHasCycles.mockResolvedValueOnce(true);
    expect(await codeOf(business.copyCampaign('acc-1', { fromCampaignId: 'c1', toCampaignId: 'c2' }))).toBe('CAMPAIGN_HAS_PLAN');
    cycles.campaignOf.mockImplementation(async (_acc, id: string) => campaign(id, id === 'c2' ? { zafras: [] } : {}));
    expect(await codeOf(business.copyCampaign('acc-1', { fromCampaignId: 'c1', toCampaignId: 'c2' }))).toBe('VALIDATION_ERROR');
  });

  it('replicate lot: targets of the campaign, scaled by hectares, overlap checked per lot', async () => {
    const result = await business.replicateLot('acc-1', { campaignId: 'c1', sourceLotId: 'l1', targetLotIds: ['l2', 'l1'] });
    expect(cycles.create.mock.calls[0][0]).toMatchObject({ lotId: 'l2', campaignId: 'c1', zafra: '2026' });
    const copied = activities.create.mock.calls[0][0];
    expect(copied.hectares).toBe(20);
    expect(copied.supplies.create[0].totalQuantity.toNumber()).toBe(40);
    expect(copied.services.create[0].totalCost.toNumber()).toBe(250);
    expect(result).toEqual({ cycles: 1, activities: 1 });

    expect(await codeOf(business.replicateLot('acc-1', { campaignId: 'c1', sourceLotId: 'l1', targetLotIds: ['l9'] }))).toBe('INVALID_REFERENCE');
    cycles.cyclesOfLot.mockResolvedValueOnce([{ id: 'x', startDate: d('2026-12-01'), endDate: d('2027-01-01') }]);
    expect(await codeOf(business.replicateLot('acc-1', { campaignId: 'c1', sourceLotId: 'l1', targetLotIds: ['l2'] }))).toBe('CYCLE_OVERLAPS');
  });

  it('findOrCreateWithin (agenda): takes the cycle whose dates hold the labor, else the oldest; none → a new one without dates', async () => {
    const key = { campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: 'soja' };
    cycles.cyclesByKey.mockResolvedValueOnce([
      { id: 'old', startDate: d('2025-01-01'), endDate: d('2025-06-01') },
      { id: 'now', startDate: d('2026-10-01'), endDate: null },
    ]);
    expect(await business.findOrCreateWithin(tx as any, 'acc-1', key, d('2026-11-01'))).toBe('now');
    expect(cycles.cyclesByKey).toHaveBeenCalledWith('acc-1', { campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: 'soja' }, tx);
    expect(cycles.lockLot).not.toHaveBeenCalled();

    cycles.cyclesByKey.mockResolvedValueOnce([{ id: 'old', startDate: d('2025-01-01'), endDate: d('2025-06-01') }]);
    expect(await business.findOrCreateWithin(tx as any, 'acc-1', key, d('2026-11-01'))).toBe('old');

    // None: lock the lot, read again (another agenda may have created it) and create.
    expect(await business.findOrCreateWithin(tx as any, 'acc-1', { ...key, cropId: ' ' }, null)).toBe('new-l1');
    expect(cycles.lockLot).toHaveBeenCalledWith('l1', tx);
    expect(cycles.cyclesByKey).toHaveBeenLastCalledWith('acc-1', { campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: null }, tx);
    expect(cycles.create).toHaveBeenLastCalledWith(
      { accountId: 'acc-1', campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: null, startDate: null, endDate: null },
      tx,
    );
    cycles.cyclesByKey.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'raced', startDate: null, endDate: null }]);
    expect(await business.findOrCreateWithin(tx as any, 'acc-1', key, null)).toBe('raced');
  });

  it('findOrCreateWithin: closed campaign 409, lot out of the layout or unknown zafra/crop 400', async () => {
    const key = { campaignId: 'c1', lotId: 'l1', zafra: '2026', cropId: 'soja' };
    cycles.campaignOf.mockResolvedValueOnce(campaign('c1', { state: CampaignState.CLOSED }));
    expect(await codeOf(business.findOrCreateWithin(tx as any, 'acc-1', key, null))).toBe('CAMPAIGN_CLOSED');
    cycles.lotOf.mockResolvedValueOnce(lot('l1', { archivedAt: new Date() }));
    expect(await codeOf(business.findOrCreateWithin(tx as any, 'acc-1', key, null))).toBe('INVALID_REFERENCE');
    expect(await codeOf(business.findOrCreateWithin(tx as any, 'acc-1', { ...key, zafra: '1999' }, null))).toBe('INVALID_REFERENCE');
    cycles.cropExists.mockResolvedValueOnce(false);
    expect(await codeOf(business.findOrCreateWithin(tx as any, 'acc-1', key, null))).toBe('INVALID_REFERENCE');
    expect(cycles.create).not.toHaveBeenCalled();
  });
});
