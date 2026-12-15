/**
 * Pure helpers shared by the CouchDB importers (no I/O): value coercion for legacy documents and
 * the stable ids that make every import idempotent.
 *
 * Legacy documents are loose: numbers typed in a form are strings ("12,5"), dates come as
 * `yyyy-MM-dd`, full ISO, `YYYYMMDD` or `Date.toString()`, statuses come in three languages.
 */
import { createHash } from 'crypto';
import { CurrencyCode } from '@prisma/client';

export type CouchDoc = Record<string, unknown> & { _id: string };

export const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

/** Trimmed text, or null when empty (or "N/A"). */
export const text = (v: unknown): string | null => {
  const s = typeof v === 'object' ? '' : str(v);
  return s && s.toUpperCase() !== 'N/A' ? s : null;
};

/** Lowercase, without accents and repeated spaces: for comparing names. */
export const norm = (v: unknown): string =>
  str(v)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * A number out of a legacy value: numbers, "12.5", "12,5", "1.234,5". Empty, NaN or anything else
 * gives null (never 0: a missing quantity is not a zero quantity).
 */
export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = str(v).replace(/\s/g, '');
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** true / "true" / "X" / "si" / 1. Missing → the fallback. */
export function bool(v: unknown, fallback = false): boolean {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return ['true', 'x', 'si', 'sí', 'yes', '1', 'sim'].includes(norm(v));
}

/**
 * A date out of the legacy formats: `yyyy-MM-dd` (as a UTC date, no time zone shift), full ISO,
 * `YYYYMMDD`, `dd/mm/yyyy` and anything `Date.parse` understands (`Date.toString()`).
 */
export function toDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v : null;
  if (typeof v === 'number') return v > 0 ? new Date(v) : null;
  const s = str(v);
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return utcDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return utcDate(+m[3], +m[2], +m[1]);
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t) : null;
}

function utcDate(y: number, mo: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : null;
}

/** The calendar day of a date (for `@db.Date` columns): the local day as typed, at 00:00 UTC. */
export function dayOf(v: unknown): Date | null {
  const s = str(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return utcDate(+m[1], +m[2], +m[3]);
  const d = toDate(v);
  return d ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) : null;
}

const CURRENCIES = new Set<string>(Object.values(CurrencyCode));

/** ISO currency of the schema enum (ARS, USD, BRL, CLP, EUR), or null. Symbols are mapped too. */
export function currency(v: unknown): CurrencyCode | null {
  const s = str(v).toUpperCase();
  const bySymbol: Record<string, string> = { $: 'ARS', AR$: 'ARS', R$: 'BRL', U$D: 'USD', U$S: 'USD', US$: 'USD', '€': 'EUR' };
  const code = bySymbol[s] ?? s;
  return CURRENCIES.has(code) ? (code as CurrencyCode) : null;
}

const NAMESPACE = 'fieldpartner/couchdb-import/v1';

/**
 * A deterministic UUID (v5 layout, SHA-1) for a legacy record: the same CouchDB document always
 * becomes the same PostgreSQL id, so re-running an import updates in place without a link column.
 * `kind` keeps kinds apart; the account goes in the key because some legacy ids are not unique
 * across accounts (e.g. `idContract`).
 */
export function stableId(kind: string, ...parts: string[]): string {
  const hash = createHash('sha1').update(NAMESPACE).update('\u0000').update([kind, ...parts].join('\u0000')).digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The `_id` of an embedded legacy object (`{_id, …}`), or the value itself when it is an id string. */
export function refId(v: unknown): string | null {
  if (v && typeof v === 'object') return text((v as Record<string, unknown>)._id) ?? text((v as Record<string, unknown>).id);
  return text(v);
}

/** First non-empty value. */
export const first = (...values: unknown[]): unknown => values.find((v) => v !== undefined && v !== null && str(v) !== '');

/** A file reference `{originalName, uniqueName}` as the new API stores it, or null. */
export function fileRef(v: unknown): { originalName: string; uniqueName: string } | null {
  if (typeof v === 'string') return text(v) ? { originalName: str(v), uniqueName: str(v) } : null;
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const uniqueName = text(o.uniqueName) ?? text(o.name);
  return uniqueName ? { originalName: text(o.originalName) ?? uniqueName, uniqueName } : null;
}

export interface PgCrop {
  id: string;
  descriptionES: string;
  descriptionPT: string | null;
  descriptionEN: string | null;
}

/**
 * A crop of the global PostgreSQL catalog for a legacy crop reference: the crop object embedded in
 * activities (`{_id, descriptionES, crop…}`), or the bare `_id` of the CouchDB `crops` db. The
 * catalog was re-created in PostgreSQL with other ids, so the match is by id first (in case it was
 * copied) and then by name in any of the three languages.
 */
export function resolveCrop(ref: unknown, couchCrops: Map<string, CouchDoc>, pgCrops: PgCrop[]): PgCrop | null {
  const id = refId(ref);
  const obj = ref && typeof ref === 'object' ? (ref as Record<string, unknown>) : null;
  const byId = id ? pgCrops.find((c) => c.id === id) : undefined;
  if (byId) return byId;
  const couch = (id && couchCrops.get(id)) || obj;
  const names = [couch?.descriptionES, couch?.descriptionPT, couch?.descriptionEN, couch?.crop, couch?.name, typeof ref === 'string' && !couchCrops.has(ref) ? ref : null]
    .map(norm)
    .filter(Boolean);
  for (const n of names) {
    const hit = pgCrops.find((c) => [c.descriptionES, c.descriptionPT, c.descriptionEN].some((d) => norm(d) === n));
    if (hit) return hit;
  }
  return null;
}
