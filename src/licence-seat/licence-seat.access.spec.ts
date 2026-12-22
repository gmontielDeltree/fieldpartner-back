import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { CHANNELS_KEY } from '../auth/channels.decorator';
import { Caller } from '../auth/roles.guard';
import { Channel } from '../common/enums/channel.enum';
import { LicenceSeatController } from './licence-seat.controller';
import { LicenceSeatService } from './licence-seat.service';

/** Who may reach the licenciador's seats and which account each caller acts on. */
describe('LicenceSeatController access', () => {
  it('is for the account ADMIN and the GENERAL_ADMIN only (a USER — the licensee admin — is out)', () => {
    expect(Reflect.getMetadata(ROLES_KEY, LicenceSeatController)).toEqual([UserRole.GENERAL_ADMIN, UserRole.ADMIN]);
  });

  it('is reachable from the licenciador and the backoffice only', () => {
    expect(Reflect.getMetadata(CHANNELS_KEY, LicenceSeatController)).toEqual([Channel.LicenceFront, Channel.Backoffice]);
  });
});

describe('LicenceSeatService (account scoping)', () => {
  const admin: Caller = { role: UserRole.ADMIN, accountId: 'acc-1' };
  const generalAdmin: Caller = { role: UserRole.GENERAL_ADMIN, accountId: null };
  let business: Record<'summary' | 'findOne' | 'assign' | 'release', jest.Mock>;
  let service: LicenceSeatService;

  beforeEach(() => {
    business = { summary: jest.fn(), findOne: jest.fn(), assign: jest.fn(), release: jest.fn() };
    service = new LicenceSeatService(business as any);
  });

  it('an ADMIN works on its own account', async () => {
    await service.summary(admin);
    await service.findOne(3, admin);
    await service.assign(3, {} as any, admin);
    await service.release(3, admin, 'acc-1');
    expect(business.summary).toHaveBeenCalledWith('acc-1');
    expect(business.findOne).toHaveBeenCalledWith('acc-1', 3);
    expect(business.assign).toHaveBeenCalledWith('acc-1', 3, {});
    expect(business.release).toHaveBeenCalledWith('acc-1', 3);
  });

  it('an ADMIN naming another account gets 403 and nothing runs', () => {
    expect(() => service.summary(admin, 'acc-2')).toThrow(ForbiddenException);
    expect(() => service.assign(1, {} as any, admin, 'acc-2')).toThrow(ForbiddenException);
    expect(() => service.release(1, admin, 'acc-2')).toThrow(ForbiddenException);
    expect(business.assign).not.toHaveBeenCalled();
    expect(business.release).not.toHaveBeenCalled();
  });

  it('a GENERAL_ADMIN must name the account', async () => {
    expect(() => service.summary(generalAdmin)).toThrow(BadRequestException);
    await service.release(2, generalAdmin, 'acc-9');
    expect(business.release).toHaveBeenCalledWith('acc-9', 2);
  });

  it('a caller without account cannot act', () => {
    expect(() => service.summary({ role: UserRole.ADMIN, accountId: null })).toThrow(ForbiddenException);
  });
});
