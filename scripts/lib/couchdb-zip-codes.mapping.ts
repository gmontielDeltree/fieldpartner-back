/**
 * Pure mapping for the CouchDB → PostgreSQL import of the postal code catalog
 * (scripts/import-couchdb-zip-codes.ts). No I/O here, so it can be unit tested.
 *
 * Legacy docs look like `{ _id, CP: "7000", locality: "TANDIL", state: "BUENOS AIRES" }`.
 */

export interface ZipCodeSource {
  /** CouchDB database name, without the environment suffix. */
  db: string;
  countryCode: string;
  /** The front read `zip-code-arg` without the `_stg` suffix and `zip-code-pry` with it. */
  usesEnvSuffix: boolean;
}

export const ZIP_CODE_SOURCES: ZipCodeSource[] = [
  { db: 'zip-code-arg', countryCode: 'AR', usesEnvSuffix: false },
  { db: 'zip-code-pry', countryCode: 'PY', usesEnvSuffix: true },
];

export interface ZipCodeRow {
  countryCode: string;
  code: string;
  locality: string;
  state: string;
}

export type ZipCodeMapping = { row: ZipCodeRow; problem: null } | { row: null; problem: string };

const text = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';

const first = (doc: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) {
    const v = text(doc[k]);
    if (v) return v;
  }
  return '';
};

/** One legacy doc → one row, or the reason it is skipped. The code is stored upper case (CPA). */
export function toZipCodeRow(doc: Record<string, unknown>, countryCode: string): ZipCodeMapping {
  const code = first(doc, ['CP', 'cp', 'code', 'zipCode']).toUpperCase();
  const locality = first(doc, ['locality', 'localidad']);
  const state = first(doc, ['state', 'provincia', 'province']);
  if (!code) return { row: null, problem: 'sin código postal (CP)' };
  if (!locality) return { row: null, problem: 'sin localidad' };
  if (!state) return { row: null, problem: 'sin provincia/departamento' };
  return { row: { countryCode, code, locality, state }, problem: null };
}

/** Business key of a row: the unique index `zip_codes_countryCode_code_locality_state_key`. */
export const zipCodeKey = (r: ZipCodeRow) => [r.countryCode, r.code, r.locality, r.state].join('|');

/** Drops repeated rows (same key) keeping the first one; returns how many were dropped. */
export function dedupeZipCodes(rows: ZipCodeRow[]): { rows: ZipCodeRow[]; duplicates: number } {
  const seen = new Set<string>();
  const out: ZipCodeRow[] = [];
  for (const r of rows) {
    const k = zipCodeKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return { rows: out, duplicates: rows.length - out.length };
}
