import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Field and lot outlines go up to 10,000 vertices (MAX_GEOMETRY_POSITIONS): ~400 KB of
  // GeoJSON, above Express's 100 KB default. 2 MB leaves room without inviting abuse.
  app.useBodyParser('json', { limit: '2mb' });

  // Security headers
  app.use(helmet());

  // Behind the deploy proxy every request comes from the proxy's IP: without this the
  // throttler (100 req/min per IP) would count all users together. TRUST_PROXY is the
  // number of proxies in front (Express 'trust proxy'); unset → not trusted (local dev).
  const trustProxy = process.env.TRUST_PROXY?.trim();
  if (trustProxy) {
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
  }

  // Optional path prefix (e.g. API_PREFIX=api) for a proxy that publishes the back under a
  // path and does not strip it. Unset → routes at the root, as in local dev.
  const apiPrefix = process.env.API_PREFIX?.trim().replace(/^\/+|\/+$/g, '');
  if (apiPrefix) app.setGlobalPrefix(apiPrefix);

  // CORS — explicit allow-list of origins; never reflect arbitrary origins with credentials.
  // Configure CORS_ORIGINS as a comma-separated list; defaults cover local Vite dev servers
  // (front and backoffice on 5173-5175, license-manager on 8081).
  const corsOrigins = (
    process.env.CORS_ORIGINS ??
    'http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:8081'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    // Idempotency-Key: optional on the POSTs with stock effect or a number (common/idempotency).
    allowedHeaders: ['Content-Type', 'Authorization', 'channel', 'Idempotency-Key'],
  });

  // Global exception filter — must be registered before pipes so it catches pipe errors too
  app.useGlobalFilters(new GlobalExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT ?? 4001;
  await app.listen(port, '0.0.0.0');

  console.log(`fieldpartner-back running on port ${port}`);
}
bootstrap();
