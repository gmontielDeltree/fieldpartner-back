import { INestApplication } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

/**
 * Path the deploy proxy publishes the back under (https://<dominio>/api/, docs/despliegue.md).
 * No route of the back starts with it.
 */
export const PROXY_PREFIX = 'api';

const LEADING_PROXY_PREFIX = new RegExp(`^/${PROXY_PREFIX}(?=/|\\?|$)`);

/** The URL without a leading `/api` segment (`/api/health?x=1` → `/health?x=1`); otherwise as is. */
export function withoutProxyPrefix(url: string): string {
  if (!LEADING_PROXY_PREFIX.test(url)) return url;
  const rest = url.slice(PROXY_PREFIX.length + 1);
  return rest.startsWith('/') ? rest : `/${rest}`;
}

/**
 * Express middleware, before the routing: the proxy may strip `/api` or pass it through, and the
 * back answers the same either way (`/api/health` and `/health`) without configuration.
 */
export function stripProxyPrefix(req: Request, _res: Response, next: NextFunction): void {
  req.url = withoutProxyPrefix(req.url);
  next();
}

/**
 * Registers `stripProxyPrefix` and the optional `API_PREFIX` (a path other than `/api` that a
 * proxy does not strip): with `API_PREFIX=back` the routes live at `/back/<route>` (and
 * `/api/back/<route>`). `API_PREFIX=api` needs no global prefix: the middleware already covers it.
 * Call it before `app.init()` / `app.listen()`.
 */
export function configureApiPrefix(app: INestApplication, apiPrefix = process.env.API_PREFIX): void {
  app.use(stripProxyPrefix);
  const prefix = apiPrefix?.trim().replace(/^\/+|\/+$/g, '');
  if (prefix && prefix !== PROXY_PREFIX) app.setGlobalPrefix(prefix);
}
