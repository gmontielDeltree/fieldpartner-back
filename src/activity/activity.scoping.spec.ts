// @nestjs/mapped-types v12 is ESM only (Node loads it, Jest does not): the update DTOs are not under test here.
jest.mock('@nestjs/mapped-types', () => ({ PartialType: (c: unknown) => c, PickType: (c: unknown) => c, OmitType: (c: unknown) => c }));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { ACCOUNT_DATA_ROLES } from '../auth/account-scope';
import { ActivityController, CropCycleController } from './activity.controller';
import { ActivityService } from './activity.service';
import { CropCycleService } from './crop-cycle.service';

const admin = { id: 'u1', role: UserRole.ADMIN, accountId: 'acc-1' } as any;
const general = { id: 'g1', role: UserRole.GENERAL_ADMIN, accountId: 'acc-0' } as any;

describe('crop cycles and activities: roles and scoping (KAN-76)', () => {
  it('both controllers are per-account data', () => {
    for (const controller of [CropCycleController, ActivityController]) {
      expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual(ACCOUNT_DATA_ROLES);
    }
  });

  it('lists and writes go to the caller account; another one is 403; by id another account is 404', async () => {
    const repo = { findAll: jest.fn().mockResolvedValue([]), findOne: jest.fn().mockResolvedValue(null) };
    const business = { create: jest.fn(), update: jest.fn(), remove: jest.fn(), copyCampaign: jest.fn(), replicateLot: jest.fn() };
    const cycles = new CropCycleService(repo as any, business as any);
    const activities = new ActivityService(repo as any, business as any);

    await cycles.findAll(admin, { campaignId: 'c1' });
    expect(repo.findAll).toHaveBeenCalledWith('acc-1', { campaignId: 'c1' });
    await expect(activities.findAll(admin, { accountId: 'acc-2' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(activities.findOne('a-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.findOne).toHaveBeenLastCalledWith('a-1', 'acc-1');
    await cycles.copyCampaign({ fromCampaignId: 'a', toCampaignId: 'b' }, admin);
    expect(business.copyCampaign).toHaveBeenCalledWith('acc-1', { fromCampaignId: 'a', toCampaignId: 'b' });
    await activities.remove('a-1', general);
    expect(business.remove).toHaveBeenCalledWith('a-1', undefined);
  });
});
