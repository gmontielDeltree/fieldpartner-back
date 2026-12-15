import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { configureApiPrefix, withoutProxyPrefix } from './api-prefix';

@Controller('health')
class ProbeController {
  @Get()
  check() {
    return { status: 'ok' };
  }
}

describe('api prefix (deploy behind the QTS proxy)', () => {
  it.each([
    ['/api/health', '/health'],
    ['/api/licence-assignments/3?accountId=a1', '/licence-assignments/3?accountId=a1'],
    ['/api', '/'],
    ['/api/', '/'],
    ['/api?x=1', '/?x=1'],
    // Only once: a second `/api` is a route (which does not exist).
    ['/api/api/health', '/api/health'],
  ])('%s → %s', (url, expected) => {
    expect(withoutProxyPrefix(url)).toBe(expected);
  });

  it.each(['/health', '/', '/apiary', '/api-docs', '/accounts/api', '/API/health'])('%s is left as is', (url) => {
    expect(withoutProxyPrefix(url)).toBe(url);
  });

  describe('routing', () => {
    let app: INestApplication;

    const start = async (apiPrefix?: string) => {
      const moduleRef = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
      app = moduleRef.createNestApplication();
      configureApiPrefix(app, apiPrefix);
      await app.init();
      return request(app.getHttpServer());
    };

    afterEach(() => app?.close());

    it('answers the same at /api/<route> and /<route> without configuration', async () => {
      const http = await start(undefined);
      await http.get('/health').expect(200, { status: 'ok' });
      await http.get('/api/health').expect(200, { status: 'ok' });
      await http.get('/api/health?probe=1').expect(200, { status: 'ok' });
      await http.get('/apiary/health').expect(404);
      await http.get('/api/unknown').expect(404);
    });

    it.each(['api', '/api/'])('API_PREFIX=%s changes nothing: both forms keep answering', async (apiPrefix) => {
      const http = await start(apiPrefix);
      await http.get('/health').expect(200);
      await http.get('/api/health').expect(200);
    });

    it('another API_PREFIX is a global prefix, with or without /api in front', async () => {
      const http = await start('back');
      await http.get('/back/health').expect(200);
      await http.get('/api/back/health').expect(200);
      await http.get('/health').expect(404);
    });
  });
});
