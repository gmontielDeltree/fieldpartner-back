import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerGuard, ThrottlerStorageService } from '@nestjs/throttler';
import { AuthController } from './auth.controller';

/**
 * Rate limits of /auth (e2e 2026-12): strict on what checks a password or a code, lenient on
 * `refresh` and `check-email`, which the fronts call on their own. Runs the real ThrottlerGuard with
 * the app's global default (100/min) and the controller's metadata.
 */
describe('AuthController throttling', () => {
  let guard: ThrottlerGuard;

  const contextFor = (handler: keyof AuthController, ip = '10.0.0.1'): ExecutionContext => {
    const req = { ip, ips: [], headers: {} };
    const res = { header: jest.fn(), setHeader: jest.fn() };
    return {
      getClass: () => AuthController,
      getHandler: () => AuthController.prototype[handler],
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
      getType: () => 'http',
    } as unknown as ExecutionContext;
  };

  /** How many requests in a row pass before the guard answers 429. */
  const allowedInARow = async (handler: keyof AuthController, max = 200): Promise<number> => {
    for (let i = 0; i < max; i++) {
      try {
        await guard.canActivate(contextFor(handler));
      } catch (error) {
        expect(error).toBeInstanceOf(ThrottlerException);
        return i;
      }
    }
    return max;
  };

  beforeEach(async () => {
    guard = new ThrottlerGuard([{ ttl: 60_000, limit: 100 }], new ThrottlerStorageService(), new Reflector());
    await guard.onModuleInit();
  });

  it.each(['login', 'completeNewPassword', 'forgotPassword', 'confirmForgotPassword', 'confirmSignUp', 'resendVerificationCode'] as const)(
    '%s: 10 per minute per IP',
    async (handler) => {
      expect(await allowedInARow(handler)).toBe(10);
    },
  );

  it.each(['refresh', 'checkEmail'] as const)('%s: 60 per minute per IP', async (handler) => {
    expect(await allowedInARow(handler)).toBe(60);
  });

  it('each route has its own count: renewing tokens does not use up the login attempts', async () => {
    expect(await allowedInARow('refresh')).toBe(60);
    expect(await allowedInARow('login')).toBe(10);
  });
});
