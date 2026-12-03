import { NotFoundException } from '@nestjs/common';
import { CampaignState } from '@prisma/client';
import { SoilAnalysisBusiness } from './soil-analysis.business';
import { assertUniqueVariables, headerOf } from './soil-analysis.rules';

const tx = { tx: true };
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (e) => e.getResponse?.().code ?? e.constructor.name,
  );

describe('SoilAnalysisBusiness (KAN-76 phase 4)', () => {
  let analyses: Record<string, jest.Mock>;
  let refs: Record<string, jest.Mock>;
  let business: SoilAnalysisBusiness;

  beforeEach(() => {
    analyses = {
      create: jest.fn(async (data) => ({ id: 's-1', ...data })),
      update: jest.fn(async (id, data) => ({ id, ...data })),
      lock: jest.fn().mockResolvedValue({ id: 's-1', accountId: 'acc-1', campaignId: null }),
      delete: jest.fn(),
    };
    refs = {
      lotOf: jest.fn().mockResolvedValue({ id: 'l1', fieldId: 'f1' }),
      campaignOf: jest.fn().mockResolvedValue({ id: 'c1', name: '26/27', state: CampaignState.ACTIVE }),
      campaignById: jest.fn().mockResolvedValue({ id: 'c1', name: '26/27', state: CampaignState.ACTIVE }),
      socialEntityOf: jest.fn().mockResolvedValue({ id: 'lab-1' }),
    };
    business = new SoilAnalysisBusiness({ $transaction: jest.fn((fn) => fn(tx)) } as any, analyses as any, refs as any);
  });

  it('create: header, values and files in one write, with the laboratory of the account', async () => {
    await business.create('acc-1', 'u-1', {
      lotId: 'l1', date: '2026-11-20', laboratoryId: 'lab-1', labReference: ' R-12 ', depth: 20,
      values: [{ variable: 'fosforo_bray', value: 12.5 }, { variable: 'materia_organica', value: 3.1 }],
      files: [{ fileName: 'a.pdf', originalName: 'informe.pdf' }],
    });
    expect(analyses.create).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1', lotId: 'l1', campaignId: null, userId: 'u-1', laboratoryId: 'lab-1', labReference: 'R-12', depth: 20,
        values: { create: [{ variable: 'fosforo_bray', value: 12.5 }, { variable: 'materia_organica', value: 3.1 }] },
        files: { create: [{ position: 0, fileName: 'a.pdf', originalName: 'informe.pdf' }] },
      }),
      tx,
    );
  });

  it('a laboratory of another account, a lot of another account or a repeated variable are 400', async () => {
    refs.socialEntityOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l1', date: '2026-11-20', laboratoryId: 'lab-x' }))).toBe('INVALID_REFERENCE');
    refs.lotOf.mockResolvedValueOnce(null);
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l-x', date: '2026-11-20' }))).toBe('INVALID_REFERENCE');
    const values = [{ variable: 'calcio', value: 1 }, { variable: 'calcio', value: 2 }];
    expect(await codeOf(business.create('acc-1', null, { lotId: 'l1', date: '2026-11-20', values }))).toBe('VALIDATION_ERROR');
    expect(analyses.create).not.toHaveBeenCalled();
  });

  it('update: values and files replaced whole when they come; closed campaign 409; another account 404', async () => {
    await business.update('s-1', 'acc-1', { values: [{ variable: 'zinc_zn', value: 0.8 }], technicalManager: null });
    expect(analyses.update).toHaveBeenCalledWith(
      's-1',
      { technicalManager: null, values: { deleteMany: {}, create: [{ variable: 'zinc_zn', value: 0.8 }] } },
      tx,
    );
    analyses.lock.mockResolvedValueOnce({ id: 's-1', accountId: 'acc-1', campaignId: 'c1' });
    refs.campaignById.mockResolvedValueOnce({ id: 'c1', name: '25/26', state: CampaignState.CLOSED });
    expect(await codeOf(business.remove('s-1', 'acc-1'))).toBe('CAMPAIGN_CLOSED');
    analyses.lock.mockResolvedValueOnce(null);
    await expect(business.update('s-1', 'acc-2', {})).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rules: unique variables; header only with what comes', () => {
    expect(() => assertUniqueVariables([{ variable: 'a' }, { variable: 'b' }])).not.toThrow();
    expect(headerOf({ characterization1: '  ', depth: undefined })).toEqual({ characterization1: null });
  });
});
