/**
 * Pure mapping of legacy campaigns and zones, and the campaign resolver every later importer uses.
 *
 *   campaigns { _id: 'campaign:<uuidv7>', campaignId (= _id, or the NAME on docs edited before
 *     2026-11-17), accountId, name, description, zoneId (free text), startDate, endDate (yyyy-MM-dd),
 *     state ('Active'|'Inactive'|'closed'|''), zafra (string[] of codes or free text; old docs: a
 *     string), lotBranchId ('legacy' | 'lot-branch:<uuid>' | missing), lotBranchMode, lotBranchPromotedAt }
 *   zones { accountId, licenceId, zone, description }
 *
 * Other documents point at a campaign in every possible way: `campaña` (whole snapshot), `campanaId`,
 * `campaignId` holding the `_id`, the business `campaignId` or the name. `CampaignIndex` resolves
 * all of them within one account.
 */
import { CampaignState } from '@prisma/client';
import { CouchDoc, norm, str, text } from './couchdb-common.mapping';
import { LEGACY_BRANCH_ID } from './couchdb-fields.mapping';

const PREDEFINED_ZAFRAS = new Set(['fina_invierno', 'fina_verano', 'gruesa_verano', 'gruesa_invierno']);

/** Same key as the front's `zafraKey`: no case, accents or extra spaces/dashes. */
export const zafraKey = (v: unknown): string =>
  str(v)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .trim();

/** Zafras of a campaign: predefined ones as their code, custom labels as typed; no repeats. */
export function campaignZafras(v: unknown): string[] {
  const list = Array.isArray(v) ? v : str(v) ? [v] : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const z of list) {
    const key = zafraKey(z);
    if (!key || key === '—' || key === '_' || seen.has(key)) continue;
    seen.add(key);
    out.push(PREDEFINED_ZAFRAS.has(key) ? key : str(z));
  }
  return out;
}

/**
 * The zafra of a record as stored in its campaign ('' = none). A zafra the campaign does not
 * declare cannot be kept (the API rejects it): '' and `unknown` set.
 */
export function matchZafra(value: unknown, zafras: string[]): { zafra: string; unknown: string | null } {
  const raw = Array.isArray(value) ? value[0] : value;
  const key = zafraKey(raw);
  if (!key) return { zafra: '', unknown: null };
  const hit = zafras.find((z) => zafraKey(z) === key);
  return hit ? { zafra: hit, unknown: null } : { zafra: '', unknown: str(raw) };
}

/** 'Active' / 'Activo' / '' → ACTIVE, 'Inactive' → INACTIVE, 'closed' / 'Cerrada' → CLOSED. */
export function campaignState(v: unknown): { state: CampaignState; known: boolean } {
  const n = norm(v);
  if (['closed', 'cerrada', 'cerrado', 'fechada', 'close'].includes(n)) return { state: CampaignState.CLOSED, known: true };
  if (['inactive', 'inactiva', 'inactivo', 'inativa'].includes(n)) return { state: CampaignState.INACTIVE, known: true };
  if (['active', 'activa', 'activo', 'ativa'].includes(n)) return { state: CampaignState.ACTIVE, known: true };
  return { state: CampaignState.ACTIVE, known: n === '' };
}

/** Branch → layout link agreed with the fields import (import-couchdb-fields.ts header). */
export const campaignBranch = (doc: CouchDoc): string => str(doc.lotBranchId) || LEGACY_BRANCH_ID;

/**
 * Resolves any legacy reference to a campaign of ONE account to its `_id`: an id string, a name,
 * or a snapshot object. Order: `_id`, then business `campaignId`, then name (only when unique).
 */
export class CampaignIndex {
  private readonly byId = new Map<string, CouchDoc>();
  private readonly byCode = new Map<string, CouchDoc[]>();
  private readonly byName = new Map<string, CouchDoc[]>();

  constructor(readonly campaigns: CouchDoc[]) {
    for (const c of campaigns) {
      this.byId.set(c._id, c);
      const code = str(c.campaignId);
      if (code) this.byCode.set(code, [...(this.byCode.get(code) ?? []), c]);
      const name = norm(c.name);
      if (name) this.byName.set(name, [...(this.byName.get(name) ?? []), c]);
    }
  }

  /** The campaign doc, or null with the reason. */
  resolve(ref: unknown): { campaign: CouchDoc | null; why: string | null } {
    const keys: string[] = [];
    if (ref && typeof ref === 'object') {
      const o = ref as Record<string, unknown>;
      for (const k of [o._id, o.campaignId, o.id, o.name]) if (text(k)) keys.push(str(k));
    } else if (text(ref)) keys.push(str(ref));
    if (!keys.length) return { campaign: null, why: 'sin campaña' };
    for (const k of keys) {
      const hit = this.byId.get(k);
      if (hit) return { campaign: hit, why: null };
    }
    for (const k of keys) {
      const hits = this.byCode.get(k) ?? [];
      if (hits.length === 1) return { campaign: hits[0], why: null };
    }
    for (const k of keys) {
      const hits = this.byName.get(norm(k)) ?? [];
      if (hits.length === 1) return { campaign: hits[0], why: null };
      if (hits.length > 1) return { campaign: null, why: `el nombre "${k}" lo tienen ${hits.length} campañas` };
    }
    return { campaign: null, why: `campaña "${keys[0]}" no existe` };
  }
}

export interface CampaignPlan {
  legacyId: string;
  data: {
    name: string;
    description: string | null;
    zafras: string[];
    startDate: Date | null;
    endDate: Date | null;
    state: CampaignState;
  };
  branchId: string;
  zoneRef: string | null;
  warnings: string[];
}

export function planCampaign(doc: CouchDoc, toDay: (v: unknown) => Date | null): CampaignPlan {
  const warnings: string[] = [];
  const state = campaignState(doc.state);
  if (!state.known) warnings.push(`estado "${str(doc.state)}" desconocido → ACTIVE`);
  const code = str(doc.campaignId);
  if (code && code !== doc._id) warnings.push(`campaignId "${code}" distinto del _id (edición vieja): se resuelve igual por _id, código o nombre`);
  let startDate = toDay(doc.startDate);
  let endDate = toDay(doc.endDate);
  if (startDate && endDate && startDate > endDate) {
    warnings.push('inicio posterior al fin → se invierten');
    [startDate, endDate] = [endDate, startDate];
  }
  return {
    legacyId: doc._id,
    data: {
      name: str(doc.name) || code || doc._id,
      description: text(doc.description),
      zafras: campaignZafras(doc.zafra ?? doc.zafras),
      startDate,
      endDate,
      state: state.state,
    },
    branchId: campaignBranch(doc),
    zoneRef: text(doc.zoneId),
    warnings,
  };
}

/** `campaign.zoneId` is free text: the zone `_id` or its name. */
export function resolveZone(ref: string | null, zones: CouchDoc[]): CouchDoc | null {
  if (!ref) return null;
  return zones.find((z) => z._id === ref) ?? zones.filter((z) => norm(z.zone ?? z.name) === norm(ref))[0] ?? null;
}
