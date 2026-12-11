import { AuthBusiness } from './auth.business';
import { BusinessException } from '../../common/exceptions/business.exception';
import { Channel } from '../../common/enums/channel.enum';

/** An access token as Cognito returns it; only the payload matters (it is not verified here). */
const issuedToken = (claims: Record<string, unknown>) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;

const DAY = 24 * 60 * 60 * 1000;

describe('AuthBusiness (KAN-66)', () => {
  let business: AuthBusiness;
  let repo: any;
  let prisma: any;
  let clients: any;

  const tokens = (claims: Record<string, unknown> = { sub: 'cog-1', origin_jti: 'sess-new' }) => ({
    accessToken: issuedToken(claims),
    refreshToken: 'refresh-tok',
    expiresIn: 3600,
  });

  const loginUser = (over: Record<string, any> = {}) => ({
    id: 'usr-1',
    cognitoId: 'cog-1',
    username: 'owner',
    email: 'owner@test.com',
    role: 'ADMIN',
    state: 'ACTIVE',
    language: 'es',
    photoName: null,
    currency: null,
    licenceId: 'lic-1',
    menuPermissions: [{ menuModuleId: 3 }, { menuModuleId: 7 }],
    licenceSeat: null,
    ...over,
    licence: {
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 30 * DAY),
      endDate: new Date(Date.now() + 30 * DAY),
      activeUsersAllowed: 3,
      ...over.licence,
      account: {
        id: 'acc-1',
        status: 'ACTIVE',
        category: 'A',
        denomination: 'Acme',
        countryCode: 'AR',
        currency: 'USD',
        companies: [{ companyLogo: 'logo.png' }],
        ...over.account,
      },
    },
  });

  const sessionState = (over: Record<string, any> = {}) => ({
    activeSessionId: 'sess-current',
    role: 'USER',
    state: 'ACTIVE',
    ...over,
    licence: {
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 30 * DAY),
      endDate: new Date(Date.now() + 30 * DAY),
      ...over.licence,
      account: { status: 'ACTIVE', category: 'A', ...over.licence?.account },
    },
  });

  const codeOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      return { code: (error as BusinessException).code, status: (error as BusinessException).getStatus() };
    }
    throw new Error('expected a BusinessException');
  };

  beforeEach(() => {
    repo = {
      findLoginUser: jest.fn().mockResolvedValue(loginUser()),
      findSessionState: jest.fn().mockResolvedValue(sessionState()),
      lockLicence: jest.fn(),
      countActiveUsers: jest.fn().mockResolvedValue(1),
      recordLogin: jest.fn(),
    };
    prisma = { $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn('tx')) };
    clients = { channelOf: jest.fn().mockReturnValue(undefined) };
    business = new AuthBusiness(prisma, repo, clients);
  });

  describe('completeLogin', () => {
    it('returns the profile with licenceId and accountLogo, and the tokens', async () => {
      const issued = tokens();
      const result = await business.completeLogin('owner@test.com', issued, Channel.FieldpartnerFront);

      expect(result.auth).toBe(issued);
      // KAN-57: the menus the user may open
      expect(result.menuIds).toEqual([3, 7]);
      expect(result.user).toEqual({
        id: 'cog-1',
        username: 'owner',
        email: 'owner@test.com',
        role: 'ADMIN',
        language: 'es',
        photoName: undefined,
        accountId: 'acc-1',
        accountName: 'Acme',
        accountLogo: 'logo.png',
        licenceId: 'lic-1',
        countryCode: 'AR',
        currency: 'USD',
      });
      // Never the internal ids of the session or the DB row.
      expect(JSON.stringify(result.user)).not.toMatch(/usr-1|sess-new/);
    });

    it('fieldpartner_front: stores the session of the new login (single session)', async () => {
      await business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront);
      expect(repo.recordLogin).toHaveBeenCalledWith('usr-1', { activate: false, activeSessionId: 'sess-new' }, 'tx');
    });

    it('fieldpartner_front without origin_jti (revocation off): stores no session', async () => {
      await business.completeLogin('owner@test.com', tokens({ sub: 'cog-1' }), Channel.FieldpartnerFront);
      expect(repo.recordLogin).toHaveBeenCalledWith('usr-1', { activate: false, activeSessionId: null }, 'tx');
    });

    it('backoffice: does not touch the front session nor the licence seats', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ role: 'GENERAL_ADMIN' }));
      await business.completeLogin('owner@test.com', tokens(), Channel.Backoffice);
      expect(repo.recordLogin).toHaveBeenCalledWith('usr-1', { activate: false });
      expect(repo.countActiveUsers).not.toHaveBeenCalled();
    });

    it('the first login activates a PENDING user, taking a seat under a licence lock', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING' }));
      repo.countActiveUsers.mockResolvedValue(2);
      await business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront);
      expect(repo.lockLicence).toHaveBeenCalledWith('lic-1', 'tx');
      expect(repo.recordLogin).toHaveBeenCalledWith('usr-1', { activate: true, activeSessionId: 'sess-new' }, 'tx');
    });

    it('rejects a PENDING user when the licence has no free seat', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING' }));
      repo.countActiveUsers.mockResolvedValue(3);
      expect(await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).toEqual({
        code: 'LICENCE_LIMIT_EXCEEDED',
        status: 403,
      });
      expect(repo.recordLogin).not.toHaveBeenCalled();
    });

    it('an ACTIVE user already holds a seat: full licence still lets them in', async () => {
      repo.countActiveUsers.mockResolvedValue(3);
      await expect(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront)).resolves.toBeDefined();
      expect(repo.lockLicence).not.toHaveBeenCalled();
    });

    it.each([
      ['a licence not ACTIVE', { status: 'SUSPENDED' }],
      ['an expired licence', { endDate: new Date(Date.now() - 2 * DAY) }],
      ['a licence that has not started', { startDate: new Date(Date.now() + DAY) }],
    ])('fieldpartner_front rejects %s', async (_label, licence) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ licence }));
      expect(await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).toEqual({
        code: 'LICENCE_EXPIRED',
        status: 403,
      });
    });

    it('the licence end date counts as a whole day', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ licence: { endDate: new Date(Date.now() - DAY / 2) } }));
      await expect(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront)).resolves.toBeDefined();
    });

    it.each(['INACTIVE', 'SUSPENDED', 'CANCELLED'])('rejects a %s user', async (state) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state }));
      expect(await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).toEqual({
        code: 'USER_INACTIVE',
        status: 403,
      });
    });

    it.each(['PENDING', 'INACTIVE', 'SUSPENDED', 'CANCELLED'])('rejects a %s account (403 ACCOUNT_INACTIVE), without activating the user', async (status) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING', account: { status } }));
      expect(await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).toEqual({
        code: 'ACCOUNT_INACTIVE',
        status: 403,
      });
      expect(repo.recordLogin).not.toHaveBeenCalled();
    });

    it.each(['INACTIVE', 'EXPIRED'])('fieldpartner_front rejects a %s licence and the PENDING user stays PENDING', async (status) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING', licence: { status } }));
      expect((await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).code).toBe('LICENCE_EXPIRED');
      expect(repo.recordLogin).not.toHaveBeenCalled();
    });

    it('rejects an account that is not ACTIVE', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ account: { status: 'SUSPENDED' } }));
      expect((await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).code).toBe(
        'ACCOUNT_INACTIVE',
      );
    });

    it('rejects a user that only exists in Cognito', async () => {
      repo.findLoginUser.mockResolvedValue(null);
      expect(await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.FieldpartnerFront))).toEqual({
        code: 'USER_NOT_FOUND',
        status: 401,
      });
    });

    it.each(['ADMIN', 'USER', null])('rejects a %s user in the backoffice (GENERAL_ADMIN only)', async (role) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ role }));
      expect((await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.Backoffice))).code).toBe(
        'ACCOUNT_CHANNEL_NOT_ALLOWED',
      );
    });

    it('rejects a Cat A account in licence_front', async () => {
      expect((await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.LicenceFront))).code).toBe(
        'ACCOUNT_CHANNEL_NOT_ALLOWED',
      );
    });

    it('licence_front: lets the ADMIN of a Cat B/C account in, activating it without touching seats', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING', account: { category: 'C' } }));
      const response = await business.completeLogin('owner@test.com', tokens(), Channel.LicenceFront);
      expect(response.user.accountId).toBe('acc-1');
      expect(repo.lockLicence).not.toHaveBeenCalled();
      expect(repo.recordLogin).toHaveBeenCalledWith('usr-1', { activate: true });
    });

    it('licence_front: lets a USER of a Cat B/C account in (KAN-60: every user of the cooperative reads)', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ role: 'USER', account: { category: 'B' } }));
      const response = await business.completeLogin('owner@test.com', tokens(), Channel.LicenceFront);
      expect(response.user.role).toBe('USER');
      expect(repo.recordLogin).toHaveBeenCalled();
    });

    it('licence_front: rejects the administrator of a seat of /licence-seats (a licensee inside the account)', async () => {
      repo.findLoginUser.mockResolvedValue(
        loginUser({ role: 'USER', account: { category: 'B' }, licenceSeat: { id: 'seat-1' } }),
      );
      expect((await codeOf(business.completeLogin('owner@test.com', tokens(), Channel.LicenceFront))).code).toBe(
        'ACCOUNT_CHANNEL_NOT_ALLOWED',
      );
      expect(repo.recordLogin).not.toHaveBeenCalled();
    });
  });

  describe('single session per request', () => {
    it('rejects a front token of a replaced session with 401 SESSION_REPLACED', async () => {
      expect(await codeOf(business.assertCurrentSession('cog-1', 'sess-old', Channel.FieldpartnerFront))).toEqual({
        code: 'SESSION_REPLACED',
        status: 401,
      });
    });

    it('accepts the current session', async () => {
      await expect(business.assertCurrentSession('cog-1', 'sess-current', Channel.FieldpartnerFront)).resolves.toBeUndefined();
    });

    it('does not apply to backoffice or licence_front tokens', async () => {
      await expect(business.assertCurrentSession('cog-1', 'sess-old', Channel.Backoffice)).resolves.toBeUndefined();
      await expect(business.assertCurrentSession('cog-1', 'sess-old', Channel.LicenceFront)).resolves.toBeUndefined();
    });

    it('shared app client (unknown channel): applies to everyone but GENERAL_ADMIN', async () => {
      expect((await codeOf(business.assertCurrentSession('cog-1', 'sess-old', undefined))).code).toBe('SESSION_REPLACED');
      repo.findSessionState.mockResolvedValue(sessionState({ role: 'GENERAL_ADMIN' }));
      await expect(business.assertCurrentSession('cog-1', 'sess-old', undefined)).resolves.toBeUndefined();
    });

    it('no stored session or a token without origin_jti: nothing to compare', async () => {
      await expect(business.assertCurrentSession('cog-1', undefined, Channel.FieldpartnerFront)).resolves.toBeUndefined();
      repo.findSessionState.mockResolvedValue(sessionState({ activeSessionId: null }));
      await expect(business.assertCurrentSession('cog-1', 'sess-old', Channel.FieldpartnerFront)).resolves.toBeUndefined();
    });

    it('a deactivated user or account loses access on the next request (401)', async () => {
      repo.findSessionState.mockResolvedValue(sessionState({ state: 'SUSPENDED' }));
      expect(await codeOf(business.assertCurrentSession('cog-1', 'sess-current', Channel.Backoffice))).toEqual({
        code: 'USER_INACTIVE',
        status: 401,
      });
      repo.findSessionState.mockResolvedValue(sessionState({ licence: { account: { status: 'INACTIVE' } } }));
      expect((await codeOf(business.assertCurrentSession('cog-1', 'sess-current', Channel.Backoffice))).code).toBe(
        'ACCOUNT_INACTIVE',
      );
    });

    it('a user that only exists in Cognito passes (the RolesGuard decides)', async () => {
      repo.findSessionState.mockResolvedValue(null);
      await expect(business.assertCurrentSession('cog-x', 'sess-old', Channel.FieldpartnerFront)).resolves.toBeUndefined();
    });
  });

  describe('licence per request and on renewal (same rule as the login)', () => {
    it.each([
      ['SUSPENDED', { status: 'SUSPENDED' }],
      ['INACTIVE', { status: 'INACTIVE' }],
      ['expired', { endDate: new Date(Date.now() - 2 * DAY) }],
      ['not yet in force', { startDate: new Date(Date.now() + 2 * DAY) }],
    ])('fieldpartner_front: a %s licence ends the open session (401 LICENCE_EXPIRED)', async (_, licence) => {
      repo.findSessionState.mockResolvedValue(sessionState({ licence }));
      expect(await codeOf(business.assertCurrentSession('cog-1', 'sess-current', Channel.FieldpartnerFront))).toEqual({
        code: 'LICENCE_EXPIRED',
        status: 401,
      });
    });

    it('the end date counts as a whole day', async () => {
      repo.findSessionState.mockResolvedValue(sessionState({ licence: { endDate: new Date(Date.now() - DAY / 2) } }));
      await expect(business.assertCurrentSession('cog-1', 'sess-current', Channel.FieldpartnerFront)).resolves.toBeUndefined();
    });

    it('backoffice and licence_front do not check the licence (the login does not either)', async () => {
      repo.findSessionState.mockResolvedValue(sessionState({ licence: { status: 'SUSPENDED' } }));
      await expect(business.assertCurrentSession('cog-1', 'sess-current', Channel.Backoffice)).resolves.toBeUndefined();
      await expect(business.assertCurrentSession('cog-1', 'sess-current', Channel.LicenceFront)).resolves.toBeUndefined();
    });

    it('shared app client: applies to users of a Cat A account, not to a GENERAL_ADMIN nor to Cat B/C', async () => {
      repo.findSessionState.mockResolvedValue(sessionState({ licence: { status: 'SUSPENDED' } }));
      expect((await codeOf(business.assertCurrentSession('cog-1', 'sess-current', undefined))).code).toBe('LICENCE_EXPIRED');
      repo.findSessionState.mockResolvedValue(sessionState({ role: 'GENERAL_ADMIN', licence: { status: 'SUSPENDED' } }));
      await expect(business.assertCurrentSession('cog-1', 'sess-current', undefined)).resolves.toBeUndefined();
      repo.findSessionState.mockResolvedValue(
        sessionState({ role: 'ADMIN', licence: { status: 'SUSPENDED', account: { category: 'B' } } }),
      );
      await expect(business.assertCurrentSession('cog-1', 'sess-current', undefined)).resolves.toBeUndefined();
    });

    it('refresh: a front token whose licence was suspended cannot renew', async () => {
      clients.channelOf.mockReturnValue(Channel.FieldpartnerFront);
      repo.findSessionState.mockResolvedValue(sessionState({ licence: { status: 'SUSPENDED' } }));
      const renewed = tokens({ sub: 'cog-1', origin_jti: 'sess-current', client_id: 'front-client' });
      expect(await codeOf(business.assertRenewable(renewed))).toEqual({ code: 'LICENCE_EXPIRED', status: 401 });
    });
  });

  describe('assertCanCompleteLogin (first login, before the new password is saved)', () => {
    it('a user that may log in passes, without writing anything', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING' }));
      await expect(business.assertCanCompleteLogin('owner@test.com', Channel.FieldpartnerFront)).resolves.toBeUndefined();
      expect(repo.recordLogin).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['an account that is not ACTIVE', { account: { status: 'INACTIVE' } }, Channel.FieldpartnerFront, 'ACCOUNT_INACTIVE'],
      ['a Cat A account in licence_front', {}, Channel.LicenceFront, 'ACCOUNT_CHANNEL_NOT_ALLOWED'],
      ['a non GENERAL_ADMIN in the backoffice', { role: 'USER' }, Channel.Backoffice, 'ACCOUNT_CHANNEL_NOT_ALLOWED'],
      ['a blocked user', { state: 'INACTIVE' }, Channel.FieldpartnerFront, 'USER_INACTIVE'],
      ['a suspended licence', { licence: { status: 'SUSPENDED' } }, Channel.FieldpartnerFront, 'LICENCE_EXPIRED'],
    ])('rejects %s (403), as the login would', async (_, over, channel, code) => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING', ...over }));
      expect(await codeOf(business.assertCanCompleteLogin('owner@test.com', channel))).toEqual({ code, status: 403 });
    });

    it('fieldpartner_front: a PENDING user without a free seat is rejected before choosing its password', async () => {
      repo.findLoginUser.mockResolvedValue(loginUser({ state: 'PENDING', licence: { activeUsersAllowed: 1 } }));
      repo.countActiveUsers.mockResolvedValue(1);
      expect((await codeOf(business.assertCanCompleteLogin('owner@test.com', Channel.FieldpartnerFront))).code).toBe(
        'LICENCE_LIMIT_EXCEEDED',
      );
    });
  });

  describe('assertRenewable', () => {
    it('reads the renewed token: a replaced session cannot renew', async () => {
      clients.channelOf.mockReturnValue(Channel.FieldpartnerFront);
      const renewed = tokens({ sub: 'cog-1', origin_jti: 'sess-old', client_id: 'front-client' });
      expect((await codeOf(business.assertRenewable(renewed))).code).toBe('SESSION_REPLACED');
      expect(repo.findSessionState).toHaveBeenCalledWith('cog-1');
      expect(clients.channelOf).toHaveBeenCalledWith('front-client');
    });

    it('the current session renews', async () => {
      await expect(business.assertRenewable(tokens({ sub: 'cog-1', origin_jti: 'sess-current' }))).resolves.toBeUndefined();
    });
  });
});
