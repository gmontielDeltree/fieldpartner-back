import { NotFoundException } from '@nestjs/common';
import { CampaignState } from '@prisma/client';
import { FieldNoteBusiness } from './field-note.business';

const tx = { tx: true };
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

describe('FieldNoteBusiness (KAN-76 phase 4)', () => {
  let notes: Record<string, jest.Mock>;
  let refs: Record<string, jest.Mock>;
  let business: FieldNoteBusiness;
  const point = { name: 'P1', longitude: -61.2, latitude: -34.5, notes: 'Chinche', details: [{ name: 'Plaga', value: 'alta' }], files: [] };

  beforeEach(() => {
    notes = {
      create: jest.fn().mockResolvedValue({ id: 'n-1' }),
      update: jest.fn(),
      lock: jest.fn().mockResolvedValue({ id: 'n-1', accountId: 'acc-1', campaignId: 'c1' }),
      insertPoints: jest.fn(),
      deletePoints: jest.fn(),
      delete: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'n-1', points: [{ id: 'p-1' }] }),
      locationsOf: jest.fn().mockResolvedValue(new Map([['p-1', { longitude: -61.2, latitude: -34.5 }]])),
    };
    refs = {
      lotOf: jest.fn().mockResolvedValue({ id: 'l1', fieldId: 'f1' }),
      campaignOf: jest.fn().mockResolvedValue({ id: 'c1', name: '26/27', state: CampaignState.ACTIVE }),
      campaignById: jest.fn().mockResolvedValue({ id: 'c1', name: '26/27', state: CampaignState.ACTIVE }),
    };
    business = new FieldNoteBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, notes as any, refs as any);
  });

  it('create: the tour with its user and its points in the same transaction', async () => {
    const [row, locations] = await business.create('acc-1', 'u-1', {
      lotId: 'l1', campaignId: 'c1', date: '2026-12-01', name: ' Recorrida ', nextVisit: '2026-12-15', points: [point],
    });
    expect(notes.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-1', lotId: 'l1', campaignId: 'c1', name: 'Recorrida', userId: 'u-1', date: new Date('2026-12-01T00:00:00.000Z'), nextVisit: new Date('2026-12-15T00:00:00.000Z') }),
      tx,
    );
    expect(notes.insertPoints).toHaveBeenCalledWith('n-1', [point], tx);
    expect(row.id).toBe('n-1');
    expect(locations.get('p-1')).toEqual({ longitude: -61.2, latitude: -34.5 });
  });

  it('lot and campaign of the account; closed campaign 409', async () => {
    refs.lotOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l-other', date: '2026-12-01', name: 'x' }))).toBe('INVALID_REFERENCE');
    refs.campaignOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l1', campaignId: 'c-other', date: '2026-12-01', name: 'x' }))).toBe('INVALID_REFERENCE');
    refs.campaignOf.mockResolvedValueOnce({ id: 'c1', name: '25/26', state: CampaignState.CLOSED });
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l1', campaignId: 'c1', date: '2026-12-01', name: 'x' }))).toBe('CAMPAIGN_CLOSED');
    expect(notes.create).not.toHaveBeenCalled();
  });

  it('update: points that come replace the stored ones; without points they stay', async () => {
    await business.update('n-1', 'acc-1', { name: 'Otra', points: [point] });
    expect(notes.update).toHaveBeenCalledWith('n-1', { name: 'Otra' }, tx);
    expect(notes.deletePoints).toHaveBeenCalledWith('n-1', tx);
    expect(notes.insertPoints).toHaveBeenCalledWith('n-1', [point], tx);
    notes.deletePoints.mockClear();
    await business.update('n-1', 'acc-1', { nextVisit: null });
    expect(notes.update).toHaveBeenLastCalledWith('n-1', { nextVisit: null }, tx);
    expect(notes.deletePoints).not.toHaveBeenCalled();
  });

  it('a tour of a closed campaign is read-only; another account is 404', async () => {
    refs.campaignById.mockResolvedValue({ id: 'c1', name: '25/26', state: CampaignState.CLOSED });
    expect(await codeOf(business.update('n-1', 'acc-1', { name: 'x' }))).toBe('CAMPAIGN_CLOSED');
    expect(await codeOf(business.remove('n-1', 'acc-1'))).toBe('CAMPAIGN_CLOSED');
    expect(notes.delete).not.toHaveBeenCalled();
    notes.lock.mockResolvedValueOnce(null);
    await expect(business.remove('n-1', 'acc-2')).rejects.toBeInstanceOf(NotFoundException);
  });
});
