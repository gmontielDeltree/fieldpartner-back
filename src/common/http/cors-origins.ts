/**
 * Origins allowed when `CORS_ORIGINS` is not set: the local Vite dev servers (front and backoffice
 * on 5173-5175, license-manager on 8081, KAN-58) and the three QTS environments, where app,
 * backoffice and licenciador share one domain (docs/despliegue.md).
 */
export const DEFAULT_CORS_ORIGINS: readonly string[] = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:8081',
  'https://developbr.qtsagro.net',
  'https://testbr.qtsagro.net',
  'https://fieldpartner.qtsagro.net',
];

/**
 * The explicit allow-list of origins: `CORS_ORIGINS` (comma-separated) replaces the default; unset
 * or empty falls back to it, so the variable is not needed to start. Never a wildcard.
 */
export function corsOrigins(value: string | undefined = process.env.CORS_ORIGINS): string[] {
  const listed = (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return listed.length ? listed : [...DEFAULT_CORS_ORIGINS];
}
