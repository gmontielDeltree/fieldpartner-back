// @nestjs/mapped-types v12 is ESM only (Node loads it, Jest does not): the update DTOs are not under test here.
jest.mock('@nestjs/mapped-types', () => ({ PartialType: (c: unknown) => c, PickType: (c: unknown) => c, OmitType: (c: unknown) => c }));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { FieldNoteController } from './field-note.controller';
import { FieldNoteService } from './field-note.service';
import { SoilAnalysisController } from '../soil-analysis/soil-analysis.controller';
import { SoilAnalysisService } from '../soil-analysis/soil-analysis.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;
const general = { id: 'g1', role: UserRole.GENERAL_ADMIN, accountId: 'acc-0' } as any;

describe('field tours and soil analyses: roles and scoping (KAN-76 phase 4)', () => {
  it('both controllers are per-account data', () => {
    for (const controller of [FieldNoteController, SoilAnalysisController]) {
      expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual(ACCOUNT_DATA_ROLES);
    }
  });

  it('lists and writes go to the caller account (with its user); another one is 403; by id another account is 404', async () => {
    const repo = { findAll: jest.fn().mockResolvedValue([]), findOne: jest.fn().mockResolvedValue(null), locationsOf: jest.fn().mockResolvedValue(new Map()) };
    const business = { create: jest.fn().mockResolvedValue([{ lot: { fieldId: 'f' }, date: new Date(), nextVisit: null, points: [] }, new Map()]), update: jest.fn(), remove: jest.fn() };
    const notes = new FieldNoteService(repo as any, business as any);
    const analyses = new SoilAnalysisService(repo as any, business as any);

    await notes.findAll(admin, { lotId: 'l1' });
    expect(repo.findAll).toHaveBeenCalledWith('acc-1', { lotId: 'l1' });
    await expect(analyses.findAll(admin, { accountId: 'acc-2' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(notes.findOne('n-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.findOne).toHaveBeenLastCalledWith('n-1', 'acc-1');
    await expect(analyses.findOne('s-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    await notes.create({ lotId: 'l1', date: '2026-12-01', name: 'Recorrida' }, admin);
    expect(business.create).toHaveBeenCalledWith('acc-1', 'u1', expect.objectContaining({ lotId: 'l1' }));
    await analyses.remove('s-1', general);
    expect(business.remove).toHaveBeenCalledWith('s-1', undefined);
  });
});
