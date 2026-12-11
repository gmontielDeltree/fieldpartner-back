import { CampaignState } from '@prisma/client';
import { dayOf } from './couchdb-common.mapping';
import { CampaignIndex, campaignState, campaignZafras, matchZafra, planCampaign, resolveZone } from './couchdb-campaigns.mapping';

describe('CouchDB import: campaigns', () => {
  it('zafras: codes normalized, custom labels kept, old single string accepted, no repeats', () => {
    expect(campaignZafras(['Gruesa Verano', 'fina_invierno', 'gruesa-verano', 'Tardía'])).toEqual(['gruesa_verano', 'fina_invierno', 'Tardía']);
    expect(campaignZafras('fina_invierno')).toEqual(['fina_invierno']);
    expect(campaignZafras(undefined)).toEqual([]);
  });

  it('matchZafra returns the campaign value, or "" and the unknown one', () => {
    expect(matchZafra('Gruesa verano', ['gruesa_verano'])).toEqual({ zafra: 'gruesa_verano', unknown: null });
    expect(matchZafra(['fina_invierno'], ['fina_invierno'])).toEqual({ zafra: 'fina_invierno', unknown: null });
    expect(matchZafra('segunda', ['gruesa_verano'])).toEqual({ zafra: '', unknown: 'segunda' });
    expect(matchZafra('', ['x'])).toEqual({ zafra: '', unknown: null });
  });

  it('state: Active / Inactive / closed / empty; unknown → ACTIVE reported', () => {
    expect(campaignState('Active').state).toBe(CampaignState.ACTIVE);
    expect(campaignState('Inactive').state).toBe(CampaignState.INACTIVE);
    expect(campaignState('closed').state).toBe(CampaignState.CLOSED);
    expect(campaignState('')).toEqual({ state: CampaignState.ACTIVE, known: true });
    expect(campaignState('Todos')).toEqual({ state: CampaignState.ACTIVE, known: false });
  });

  describe('CampaignIndex (every legacy way to point at a campaign)', () => {
    const c1 = { _id: 'campaign:01', campaignId: 'campaign:01', name: 'Camp 25-26', accountId: 'A' };
    const c2 = { _id: 'campaign:02', campaignId: '2527', name: 'Camp 26-27', accountId: 'A' }; // edited before 2026-11-17
    const dupA = { _id: 'campaign:03', name: 'Repetida', accountId: 'A' };
    const dupB = { _id: 'campaign:04', name: 'repetida', accountId: 'A' };
    const index = new CampaignIndex([c1, c2, dupA, dupB]);
    it('by _id', () => expect(index.resolve('campaign:01').campaign).toBe(c1));
    it('by business campaignId (the name saved by the old edit bug)', () => expect(index.resolve('2527').campaign).toBe(c2));
    it('by name, case-insensitive', () => expect(index.resolve('camp 26-27').campaign).toBe(c2));
    it('by a snapshot object (actividad.campaña)', () => expect(index.resolve({ campaignId: '2527', name: 'otro' }).campaign).toBe(c2));
    it('an ambiguous name is not resolved', () => expect(index.resolve('Repetida')).toEqual({ campaign: null, why: expect.stringContaining('2 campañas') }));
    it('unknown', () => expect(index.resolve('nada').campaign).toBeNull());
  });

  it('planCampaign: dates as days, swapped when inverted, branch legacy by default', () => {
    const plan = planCampaign({ _id: 'campaign:9', name: 'X', startDate: '2026-12-01', endDate: '2026-06-01', state: 'closed', zafra: ['gruesa_verano'] }, dayOf);
    expect(plan.data.startDate?.toISOString()).toBe('2026-06-01T00:00:00.000Z');
    expect(plan.data.state).toBe(CampaignState.CLOSED);
    expect(plan.branchId).toBe('legacy');
    expect(plan.warnings.join()).toContain('se invierten');
    expect(planCampaign({ _id: 'c', lotBranchId: 'lot-branch:c' }, dayOf).branchId).toBe('lot-branch:c');
  });

  it('resolveZone: zoneId is free text (zone _id or name)', () => {
    const zones = [{ _id: 'z1', zone: 'Norte' }];
    expect(resolveZone('z1', zones)?._id).toBe('z1');
    expect(resolveZone('norte', zones)?._id).toBe('z1');
    expect(resolveZone('Sur', zones)).toBeNull();
  });
});
