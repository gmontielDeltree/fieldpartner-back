/**
 * Shared helpers for the migration scripts (KAN-80): new-migration, check-schema-drift and
 * check-migrations. They talk to the Prisma CLI and git; no Nest, no Prisma client.
 */
import { execFileSync } from 'child_process';
import { readdirSync } from 'fs';
import { join } from 'path';

export const MIGRATIONS_DIR = join(__dirname, '..', '..', 'prisma', 'migrations');
export const SCHEMA_PATH = join(__dirname, '..', '..', 'prisma', 'schema.prisma');

/** `<14 digits>_<snake_case>`: the folder name Prisma sorts by. */
export const MIGRATION_NAME = /^\d{14}_[a-z0-9]+(_[a-z0-9]+)*$/;

/**
 * Statements that `prisma migrate diff` always proposes but that must NOT run, because the
 * object is hand-written SQL that Prisma cannot express (see CLAUDE.md § Prisma).
 * - `stocks_identity_key`: unique index with NULLS NOT DISTINCT (KAN-71).
 */
const MANUAL_OBJECTS: RegExp[] = [/-- DropIndex\r?\nDROP INDEX "stocks_identity_key";\r?\n?/g];

/** The diff without the manual-object statements, trimmed. Empty string = no changes. */
export const stripManualObjects = (sql: string): string => {
  let out = sql;
  for (const pattern of MANUAL_OBJECTS) out = out.replace(pattern, '');
  out = out.replace(/^-- This is an empty migration\.\s*$/m, '');
  return out.trim();
};

// The CLI's own entry point, run with this Node: no shell, so the URL is passed as is.
const PRISMA_CLI = require.resolve('prisma/build/index.js');

/** Runs the Prisma CLI and returns stdout. Throws (with stderr shown) on a non-zero exit. */
export const prisma = (args: string[]): string =>
  execFileSync(process.execPath, [PRISMA_CLI, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

/** SQL that takes the database at `url` to the current schema.prisma (manual objects removed). */
export const pendingSchemaSql = (url: string): string =>
  stripManualObjects(
    prisma(['migrate', 'diff', '--from-url', url, '--to-schema-datamodel', SCHEMA_PATH, '--script']),
  );

/** Migration folder names in the working tree, sorted. */
export const localMigrations = (): string[] =>
  readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** The current UTC time as Prisma's migration timestamp (yyyymmddHHMMSS). */
export const utcTimestamp = (date = new Date()): string =>
  date.toISOString().replace(/[-:T]/g, '').slice(0, 14);

/**
 * Timestamp for a new migration: now, or one second after the latest existing one when that
 * is already later (migration folders run in name order, so a new one must sort last).
 */
export const nextTimestamp = (existing: string[], now = utcTimestamp()): string => {
  const latest = existing.map((name) => name.slice(0, 14)).sort().pop();
  if (!latest || now > latest) return now;
  return (BigInt(latest) + BigInt(1)).toString();
};

export const requireDatabaseUrl = (): string => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no está definida (copiá .env.example a .env).');
    process.exit(2);
  }
  return url;
};
