import { ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../auth/public.decorator';
import { HealthController } from './health.controller';
import { HealthRepository } from './health.repository';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let repository: { ping: jest.Mock };
  let service: HealthService;

  beforeEach(() => {
    repository = { ping: jest.fn() };
    service = new HealthService(repository as unknown as HealthRepository);
  });

  it('answers ok when the database responds', async () => {
    repository.ping.mockResolvedValue(undefined);
    await expect(service.check()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('answers 503 without details when the database is down', async () => {
    repository.ping.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1:5432'));
    const error = await service.check().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((error as ServiceUnavailableException).getResponse())).not.toContain('ECONNREFUSED');
  });

  it('is public (no token needed by the proxy or the platform)', () => {
    expect(new Reflector().get(IS_PUBLIC_KEY, HealthController)).toBe(true);
  });
});
