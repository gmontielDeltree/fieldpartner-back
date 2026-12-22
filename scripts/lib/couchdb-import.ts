/**
 * I/O shared by the CouchDB importers: reading CouchDB, command line options, the per-account
 * transaction with dry-run rollback and the printed report. The mapping rules live in the pure
 * `*.mapping.ts` files next to this one.
 *
 * Conventions of every `import:couch-*` script:
 * - COUCHDB_URL=https://user:pass@host/ (required) and COUCHDB_DB_SUFFIX=_stg for the staging dbs.
 * - dry run by default: each account runs inside a transaction that is rolled back, so the report
 *   is exactly what `--apply` would write. `--apply` commits.
 * - one transaction per account: an error leaves that account untouched and the run continues.
 * - `--account=<CouchDB accountId>` imports one account; `--into=<PostgreSQL account id>` (with
 *   --account) loads it into another account (e.g. a local test account).
 * - idempotent: ids are `stableId(...)` of the legacy ids, so re-running updates in place.
 */
import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { CouchDoc, str } from './couchdb-common.mapping';

export type Tx = Prisma.TransactionClient;

export const APPLY = process.argv.includes('--apply');
export const SUFFIX = process.env.COUCHDB_DB_SUFFIX ?? '';
export const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]?.trim() || null;
export const ONLY_ACCOUNT = arg('account');
export const INTO_ACCOUNT = arg('into');

/** Databases the front never suffixes (pouchdbService). */
const UNSUFFIXED = new Set(['campaing-expenses', 'zip-code-arg']);

function couch(): { origin: string; auth: string } {
  const raw = process.env.COUCHDB_URL;
  if (!raw) throw new Error('COUCHDB_URL is not set');
  const url = new URL(raw);
  const auth = Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64');
  return { origin: `${url.origin}${url.pathname.replace(/\/$/, '')}`, auth };
}

/**
 * `_all_docs` in pages of 500; `prefix` limits it to an id prefix. A database that does not exist
 * (404) reads as empty when `optional`, so an importer still runs on an installation without it.
 */
export async function fetchAll(db: string, opts: { prefix?: string; optional?: boolean } = {}): Promise<CouchDoc[]> {
  const { origin, auth } = couch();
  const name = UNSUFFIXED.has(db) ? db : `${db}${SUFFIX}`;
  const docs: CouchDoc[] = [];
  let startkey = opts.prefix ?? '';
  for (let skip = 0; ; skip = 1) {
    const params = new URLSearchParams({ include_docs: 'true', limit: '500', skip: String(skip) });
    if (startkey) params.set('startkey', JSON.stringify(startkey));
    if (opts.prefix) params.set('endkey', JSON.stringify(`${opts.prefix}￰`));
    const res = await fetch(`${origin}/${encodeURIComponent(name)}/_all_docs?${params}`, { headers: { Authorization: `Basic ${auth}` } });
    if (res.status === 404 && opts.optional) return docs;
    if (!res.ok) throw new Error(`CouchDB ${name}: HTTP ${res.status}`);
    const { rows } = (await res.json()) as { rows: { id: string; doc?: CouchDoc }[] };
    docs.push(...rows.map((r) => r.doc).filter((d): d is CouchDoc => Boolean(d) && !d._id.startsWith('_design/')));
    if (rows.length < 500) return docs;
    startkey = rows[rows.length - 1].id;
  }
}

/** Counters and lines of one account (or of the platform catalogs). */
export class Report {
  readonly lines: string[] = [];
  readonly counts = new Map<string, { created: number; updated: number; skipped: number }>();
  warnings = 0;

  private bucket(entity: string) {
    let c = this.counts.get(entity);
    if (!c) this.counts.set(entity, (c = { created: 0, updated: 0, skipped: 0 }));
    return c;
  }
  created(entity: string, n = 1) {
    this.bucket(entity).created += n;
  }
  updated(entity: string, n = 1) {
    this.bucket(entity).updated += n;
  }
  /** Saved: created or updated. */
  saved(entity: string, existed: boolean) {
    if (existed) this.updated(entity);
    else this.created(entity);
  }
  skipped(entity: string, why: string) {
    this.bucket(entity).skipped++;
    this.warn(`${entity}: NO se importa — ${why}`);
  }
  warn(line: string) {
    this.warnings++;
    this.lines.push(`  ⚠ ${line}`);
  }
  info(line: string) {
    this.lines.push(`  ${line}`);
  }
  summary(): string {
    const parts = [...this.counts].map(([k, c]) => `${k} +${c.created} ~${c.updated}${c.skipped ? ` ✗${c.skipped}` : ''}`);
    return `  = ${parts.join(' · ') || 'nada'} · avisos ${this.warnings}`;
  }
  mergeInto(total: Report) {
    for (const [k, c] of this.counts) {
      const t = total.bucket(k);
      t.created += c.created;
      t.updated += c.updated;
      t.skipped += c.skipped;
    }
    total.warnings += this.warnings;
  }
}

class DryRunRollback extends Error {}

/**
 * Runs `work` for one unit (an account, or the platform catalogs) in its own transaction: rolled
 * back in a dry run, committed with --apply. Prints the report either way. Returns false on error.
 */
export async function inTransaction(
  prisma: PrismaClient,
  header: string,
  total: Report,
  work: (tx: Tx, report: Report) => Promise<void>,
): Promise<boolean> {
  const report = new Report();
  try {
    await prisma.$transaction(
      async (tx) => {
        await work(tx, report);
        if (!APPLY) throw new DryRunRollback();
      },
      { timeout: 600_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (!(err instanceof DryRunRollback)) {
      console.log(`${header}\n${report.lines.join('\n')}\n  ✗ ERROR, queda sin cambios: ${(err as Error).message}\n`);
      return false;
    }
  }
  console.log(`${header}\n${report.lines.join('\n')}\n${report.summary()}\n`);
  report.mergeInto(total);
  return true;
}

/**
 * Groups documents by their CouchDB `accountId` and maps each to its PostgreSQL account (same id,
 * or --into). Accounts missing in PostgreSQL are reported and left out.
 */
export async function accountsToImport(
  prisma: PrismaClient,
  couchAccountIds: Iterable<string>,
): Promise<{ couchId: string; pgId: string }[]> {
  const ids = [...new Set([...couchAccountIds].map(str).filter(Boolean))].filter((id) => !ONLY_ACCOUNT || id === ONLY_ACCOUNT).sort();
  if (INTO_ACCOUNT && !ONLY_ACCOUNT) throw new Error('--into needs --account');
  const out: { couchId: string; pgId: string }[] = [];
  for (const couchId of ids) {
    const pgId = INTO_ACCOUNT ?? couchId;
    if (await prisma.account.findUnique({ where: { id: pgId }, select: { id: true } })) out.push({ couchId, pgId });
    else console.log(`Cuenta ${couchId}: no existe en PostgreSQL → se omite (correr antes import:couch-accounts)\n`);
  }
  return out;
}

export function printMode(): void {
  console.log(APPLY ? 'Mode: APPLY (writing to PostgreSQL)\n' : 'Mode: dry run (nothing is written; use --apply)\n');
}

export function finish(total: Report, failed: number): void {
  console.log(`TOTAL:${total.summary().slice(3)}${failed ? ` · cuentas con error ${failed}` : ''}`);
  console.log(APPLY ? '\nDone.' : '\nDry run finished. Re-run with --apply to write.');
  if (failed) process.exitCode = 1;
}

/** Docs of one CouchDB account. */
export const ofAccount = (docs: CouchDoc[], couchId: string) => docs.filter((d) => str(d.accountId) === couchId);
