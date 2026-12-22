import { UserRole } from '@prisma/client';
import { CHANNELS_KEY } from '../auth/channels.decorator';
import { ROLES_KEY } from '../auth/roles.decorator';
import { Channel } from '../common/enums/channel.enum';
import { AccountController } from './account.controller';

describe('AccountController — licence and status are platform administration', () => {
  it.each(['update', 'updateLicence'])('%s: GENERAL_ADMIN only, backoffice channel', (method) => {
    const handler = (AccountController.prototype as any)[method];
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserRole.GENERAL_ADMIN]);
    expect(Reflect.getMetadata(CHANNELS_KEY, handler)).toEqual([Channel.Backoffice]);
  });
});
