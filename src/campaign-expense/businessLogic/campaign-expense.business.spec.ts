import { NotFoundException } from '@nestjs/common';
import { CampaignState } from '@prisma/client';
import { CampaignExpenseBusiness } from './campaign-expense.business';

const tx = { tx: true };

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

const campaign = (id: string, state: CampaignState = CampaignState.ACTIVE, zafras: string[] = []) => ({ id, name: id, state, zafras });

describe('CampaignExpenseBusiness (KAN-73)', () => {
  let expenses: Record<string, jest.Mock>;
  let business: CampaignExpenseBusiness;

  beforeEach(() => {
    expenses = {
      campaignOf: jest.fn(async (_acc, id: string) =>
        id === 'closed' ? campaign(id, CampaignState.CLOSED) : id === 'z' ? campaign(id, CampaignState.ACTIVE, ['2026']) : campaign(id),
      ),
      fieldExists: jest.fn().mockResolvedValue(true),
      lotOfField: jest.fn().mockResolvedValue(true),
      cropExists: jest.fn().mockResolvedValue(true),
      create: jest.fn(async (data) => ({ id: 'ce-1', ...data })),
      lock: jest.fn().mockResolvedValue({ id: 'ce-1', accountId: 'acc-1', campaignId: 'c1', zafra: '', fieldId: 'f1', lotId: 'l1' }),
      update: jest.fn(async (id, data) => ({ id, ...data })),
      deleteHarvest: jest.fn(),
      remove: jest.fn(),
    };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)) };
    business = new CampaignExpenseBusiness(prisma as any, expenses as any);
  });

  const dto = (over: Record<string, unknown> = {}) =>
    ({
      campaignId: 'c1',
      fieldId: 'f1',
      lotId: 'l1',
      cropId: 'soja',
      cropName: ' Soja ',
      hectares: 40,
      alternativeCurrency: '',
      inputs: [{ laborName: 'Siembra', inputName: 'Semilla', quantityPerHa: 2, hectares: 40, unitValue: 10, totalValue: 999 }],
      harvest: { cropName: 'Soja', yieldQuantity: 120, unitValue: 250 },
      services: [{ service: 'Siembra', units: 40, unitValue: 12.5, date: '2026-11-01' }],
      machineries: [{ vehicleName: 'Tractor', hours: 5, concepts: [{ conceptName: 'Gasoil', quantity: 100, unitValue: 2 }] }],
      additionals: [{ date: '2026-11-02', expenseTypeName: 'Flete', amount: 300 }],
      ...over,
    }) as any;

  it('create: one write with every line, totals computed by the back, texts trimmed', async () => {
    await business.create('acc-1', dto());
    const data = expenses.create.mock.calls[0][0];
    expect(data).toMatchObject({ accountId: 'acc-1', campaignId: 'c1', zafra: '', fieldId: 'f1', lotId: 'l1', cropId: 'soja', cropName: 'Soja', alternativeCurrency: null, hectares: 40 });
    expect(data.inputs.create[0]).toMatchObject({ position: 0, laborName: 'Siembra', unitValue: 10 });
    expect(data.inputs.create[0].totalValue.toNumber()).toBe(800);
    expect(data.harvest.create.totalValue.toNumber()).toBe(30000);
    expect(data.services.create[0].totalValue.toNumber()).toBe(500);
    expect(data.services.create[0].date).toEqual(new Date('2026-11-01T00:00:00.000Z'));
    expect(data.machineries.create[0].totalValue.toNumber()).toBe(200);
    expect(data.machineries.create[0].concepts.create[0].totalValue.toNumber()).toBe(200);
    expect(data.additionals.create[0]).toMatchObject({ amount: 300, expenseTypeName: 'Flete', date: new Date('2026-11-02T00:00:00.000Z') });
    expect(expenses.create.mock.calls[0][1]).toBe(tx);
  });

  it('create: closed campaign is 409; references of another account or a lot of another field are 400', async () => {
    expect(await codeOf(business.create('acc-1', dto({ campaignId: 'closed' })))).toBe('CAMPAIGN_CLOSED');
    expenses.campaignOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expenses.fieldExists.mockResolvedValueOnce(false);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expenses.lotOfField.mockResolvedValueOnce(false);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expenses.cropExists.mockResolvedValueOnce(false);
    expect(await codeOf(business.create('acc-1', dto()))).toBe('INVALID_REFERENCE');
    expect(await codeOf(business.create('acc-1', dto({ campaignId: 'z', zafra: '2025' })))).toBe('INVALID_REFERENCE');
    expect(expenses.create).not.toHaveBeenCalled();
  });

  it('update: locks the expense; the lines that come replace the stored ones, the others stay', async () => {
    await business.update('ce-1', 'acc-1', { inputs: [], alternativeCurrencyRate: 1000 } as any);
    expect(expenses.lock).toHaveBeenCalledWith('ce-1', 'acc-1', tx);
    const data = expenses.update.mock.calls[0][1];
    expect(data.inputs).toEqual({ deleteMany: {}, create: [] });
    expect(data).not.toHaveProperty('services');
    expect(data).toMatchObject({ campaignId: 'c1', zafra: '', fieldId: 'f1', lotId: 'l1', alternativeCurrencyRate: 1000 });
    expect(expenses.deleteHarvest).not.toHaveBeenCalled();
    expect(expenses.fieldExists).not.toHaveBeenCalled();
  });

  it('update: harvest null removes it; an object replaces it', async () => {
    await business.update('ce-1', 'acc-1', { harvest: null } as any);
    expect(expenses.deleteHarvest).toHaveBeenCalledWith('ce-1', tx);
    expect(expenses.update.mock.calls[0][1]).not.toHaveProperty('harvest');
    await business.update('ce-1', 'acc-1', { harvest: { yieldQuantity: 1, unitValue: 2 } } as any);
    expect(expenses.update.mock.calls[1][1].harvest.create.totalValue.toNumber()).toBe(2);
  });

  it('update: the stored campaign or the new one closed is 409; another account is 404', async () => {
    expenses.lock.mockResolvedValueOnce({ id: 'ce-1', accountId: 'acc-1', campaignId: 'closed', zafra: '', fieldId: 'f1', lotId: 'l1' });
    expect(await codeOf(business.update('ce-1', 'acc-1', { hectares: 1 } as any))).toBe('CAMPAIGN_CLOSED');
    expect(await codeOf(business.update('ce-1', 'acc-1', { campaignId: 'closed' } as any))).toBe('CAMPAIGN_CLOSED');
    expenses.lock.mockResolvedValueOnce(null);
    await expect(business.update('ce-1', 'acc-2', {} as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(expenses.update).not.toHaveBeenCalled();
  });

  it('update: moving to another lot validates the place against the owner', async () => {
    await business.update('ce-1', undefined, { lotId: 'l2' } as any);
    expect(expenses.lotOfField).toHaveBeenCalledWith('f1', 'l2', tx);
    expect(expenses.fieldExists).toHaveBeenCalledWith('acc-1', 'f1', tx);
  });

  it('remove: closed campaign is 409, otherwise it deletes', async () => {
    await business.remove('ce-1', 'acc-1');
    expect(expenses.remove).toHaveBeenCalledWith('ce-1', tx);
    expenses.lock.mockResolvedValueOnce({ id: 'ce-1', accountId: 'acc-1', campaignId: 'closed', zafra: '', fieldId: 'f1', lotId: 'l1' });
    expect(await codeOf(business.remove('ce-1', 'acc-1'))).toBe('CAMPAIGN_CLOSED');
    expect(expenses.remove).toHaveBeenCalledTimes(1);
  });
});
