/**
 * One-off import of the postal code catalog from CouchDB into PostgreSQL (KAN-76):
 *   zip-code-arg → zip_codes (AR), zip-code-pry → zip_codes (PY).
 *
 * Usage (from fieldpartner-back/):
 *   COUCHDB_URL=https://user:pass@host/ npx ts-node --transpile-only scripts/import-couchdb-zip-codes.ts
 *   ...add --apply to write (default is a dry run that only prints the plan).
 *   COUCHDB_DB_SUFFIX=_stg to read the staging databases (only zip-code-pry has one, as in the front).
 *
 * Idempotent: rows are keyed by country + code + locality + state (unique index) and written
 * with `createMany({ skipDuplicates: true })`, so re-running only adds what is missing.
 * Docs without code, locality or state are skipped and listed in the report.
 *
 * Scripts sit outside the module structure: they talk to Prisma directly on purpose.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { dedupeZipCodes, toZipCodeRow, ZIP_CODE_SOURCES, ZipCodeRow, zipCodeKey } from './lib/couchdb-zip-codes.mapping';

type CouchDoc = Record<string, unknown> & { _id: string };

const APPLY = process.argv.includes('--apply');
const SUFFIX = process.env.COUCHDB_DB_SUFFIX ?? '';
const PAGE = 5_000;
const CHUNK = 1_000;
const prisma = new PrismaClient();

async function fetchAll(db: string): Promise<CouchDoc[]> {
  const raw = process.env.COUCHDB_URL;
  if (!raw) throw new Error('COUCHDB_URL is not set');
  const url = new URL(raw);
  const auth = Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64');
  const docs: CouchDoc[] = [];
  // Paged by key: the Argentine catalog is tens of thousands of docs.
  let startkey: string | null = null;
  for (;;) {
    const params = new URLSearchParams({ include_docs: 'true', limit: String(PAGE + 1) });
    if (startkey !== null) params.set('startkey', JSON.stringify(startkey));
    const res = await fetch(`${url.origin}/${db}/_all_docs?${params}`, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error(`CouchDB ${db}: HTTP ${res.status}`);
    const body = (await res.json()) as { rows: { id: string; doc: CouchDoc }[] };
    const page = body.rows.slice(0, PAGE);
    docs.push(...page.map((r) => r.doc).filter((d) => d && !d._id.startsWith('_design/')));
    if (body.rows.length <= PAGE) break;
    startkey = body.rows[PAGE].id;
  }
  return docs;
}

async function main() {
  console.log(APPLY ? 'Mode: APPLY (writing to PostgreSQL)\n' : 'Mode: dry run (nothing is written; use --apply)\n');
  const report: string[] = [];
  const rows: ZipCodeRow[] = [];

  for (const source of ZIP_CODE_SOURCES) {
    const db = `${source.db}${source.usesEnvSuffix ? SUFFIX : ''}`;
    const docs = await fetchAll(db);
    let skipped = 0;
    for (const doc of docs) {
      const mapped = toZipCodeRow(doc, source.countryCode);
      if (mapped.row) rows.push(mapped.row);
      else {
        skipped++;
        report.push(`${db} ${doc._id}: ${mapped.problem}`);
      }
    }
    console.log(`CouchDB ${db}: ${docs.length} docs, ${skipped} skipped`);
  }

  const { rows: unique, duplicates } = dedupeZipCodes(rows);
  const existing = new Set(
    (await prisma.zipCode.findMany({ select: { countryCode: true, code: true, locality: true, state: true } })).map(zipCodeKey),
  );
  const missing = unique.filter((r) => !existing.has(zipCodeKey(r)));

  if (report.length) console.log(`\nSkipped docs:\n${report.join('\n')}`);
  console.log(`\nrows: ${unique.length} (${duplicates} repeated in CouchDB), already in PostgreSQL: ${unique.length - missing.length}, new: ${missing.length}`);

  if (APPLY) {
    let created = 0;
    for (let i = 0; i < missing.length; i += CHUNK) {
      created += (await prisma.zipCode.createMany({ data: missing.slice(i, i + CHUNK), skipDuplicates: true })).count;
    }
    console.log(`created: ${created}`);
  }
  console.log(APPLY ? '\nDone.' : '\nDry run finished. Re-run with --apply to write.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
