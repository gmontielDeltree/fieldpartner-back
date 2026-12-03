/**
 * Pure mapping of the labors of the legacy CouchDB `fields` database (KAN-76 model):
 *
 *   ciclo:<campanaId>:<loteId>:<uuidv7>   → crop_cycles (+ valuation prices)
 *   planactividad:<uuidv7> (+ planlinsumo:, planlabor: lines) → activities PLANNED, inPlan
 *   actividad:<date>:<uuid>               → activities SCHEDULED / EXECUTED (+ supplies, services, vehicles, sowing)
 *   ejecucion:<…>:<…>                     → activity_executions (+ lines), linked by `actividad_uuid`
 *
 * Shapes and historical variants: see docs/migracion-de-datos.md § Labores. The rules that decide the
 * state of each imported labor are `decideStatus` (tested in the spec): every row ends in a state the
 * API's state machine accepts and coherent with its children.
 */
import { ActivityStatus, ActivityType, CurrencyOperation, Prisma } from '@prisma/client';
import { serviceCost, supplyAmounts } from '../../src/activity/businessLogic/activity.rules';
import { CouchDoc, dayOf, first, norm, num, refId, str, text, toDate } from './couchdb-common.mapping';

type Decimal = Prisma.Decimal;

// ── Kinds and states ─────────────────────────────────────────────────────────

const TYPES: Record<string, ActivityType | 'FIELD_NOTE' | 'SOIL_ANALYSIS'> = {
  siembra: ActivityType.SOWING, sowing: ActivityType.SOWING, plantio: ActivityType.SOWING, semeadura: ActivityType.SOWING,
  cosecha: ActivityType.HARVEST, harvesting: ActivityType.HARVEST, harvest: ActivityType.HARVEST, colheita: ActivityType.HARVEST,
  aplicacion: ActivityType.APPLICATION, application: ActivityType.APPLICATION, aplicacao: ActivityType.APPLICATION,
  preparado: ActivityType.PREPARATION, preparation: ActivityType.PREPARATION, preparo: ActivityType.PREPARATION,
  otro: ActivityType.OTHER, other: ActivityType.OTHER, outro: ActivityType.OTHER,
  nota: 'FIELD_NOTE', note: 'FIELD_NOTE',
  analisis_suelo: 'SOIL_ANALYSIS', soil_analysis: 'SOIL_ANALYSIS',
};

/** Labor type; recorridas and soil analyses belong to other modules (not imported here). */
export const activityType = (tipo: unknown) => TYPES[norm(tipo).replace(/\s+/g, '_')] ?? null;

/** Legacy estado → what it claims. Lit-era numbers: 1 = done, 0 = pending. */
export function legacyState(v: unknown): 'done' | 'pending' | 'planned' | 'unknown' {
  if (v === 1 || v === true) return 'done';
  if (v === 0 || v === undefined || v === null || v === '') return 'pending';
  const n = norm(v);
  if (['completada', 'completado', 'ejecutada', 'ejecutado', 'executed', 'completed', 'done', 'concluida', '1'].includes(n)) return 'done';
  if (['pendiente', 'pending', 'en_proceso', 'en proceso', 'programada', 'scheduled', '0'].includes(n)) return 'pending';
  if (['planificada', 'planned', 'planejada'].includes(n)) return 'planned';
  return 'unknown';
}

/** A "confirm execution" stub: no lines, only the date (Activities/index.tsx). */
export const isStubExecution = (e: CouchDoc) => {
  const d = (e.detalles ?? {}) as Record<string, unknown>;
  return !Array.isArray(d.dosis) && !Array.isArray(d.servicios) && !Array.isArray(d.vehiculos) && !d.cultivo && !d.rinde_obtenido;
};

const execDate = (e: CouchDoc) => toDate((e.detalles as Record<string, unknown> | undefined)?.fecha_ejecucion)?.getTime() ?? 0;

/** Executions grouped by `actividad_uuid` (the only reliable link: the `_id` format changed 4 times). */
export function executionsByActivity(executions: CouchDoc[]): Map<string, CouchDoc[]> {
  const out = new Map<string, CouchDoc[]>();
  for (const e of executions) {
    const key = str(e.actividad_uuid);
    if (key) out.set(key, [...(out.get(key) ?? []), e]);
  }
  return out;
}

export interface StatusDecision {
  status: ActivityStatus;
  /** Where the execution data comes from: an `ejecucion:` doc, the labor itself, or none. */
  execution: { source: CouchDoc; synthesized: boolean } | null;
  warnings: string[];
}

/**
 * THE import rule for the state of a legacy labor (docs/migracion-de-datos.md § Estados):
 * 1. It has an `ejecucion:` doc (whatever its `estado` says: before 2025-11 executing did not mark
 *    the labor completed) → EXECUTED with that execution. Several → the latest full one (pre-2026-05
 *    executions were not idempotent); a stub without lines → the labor's own lines.
 * 2. `completada` (or Lit 1) without execution but with `detalles.fecha_ejecucion` (completed in place
 *    by the old admin page) → EXECUTED, execution built from the labor's lines.
 * 3. `completada` with no execution and no execution date → DEGRADED to SCHEDULED and reported: an
 *    EXECUTED labor is read-only, a SCHEDULED one can still be executed (or fixed) in the app.
 * 4. `pendiente` / `en_proceso` / Lit 0 / empty → SCHEDULED (no withdrawal order: stock starts from
 *    zero; the reservation is made when the user edits or reschedules it).
 * 5. `planificada` → PLANNED in the plan. Unknown → SCHEDULED, reported.
 */
export function decideStatus(actividad: CouchDoc, executions: CouchDoc[]): StatusDecision {
  const warnings: string[] = [];
  const state = legacyState(actividad.estado);
  if (executions.length) {
    const full = executions.filter((e) => !isStubExecution(e)).sort((a, b) => execDate(b) - execDate(a));
    const chosen = full[0] ?? [...executions].sort((a, b) => execDate(b) - execDate(a))[0];
    if (executions.length > 1) warnings.push(`${executions.length} ejecuciones de la misma labor → se usa ${chosen._id}`);
    if (state !== 'done') warnings.push(`estado "${str(actividad.estado)}" pero tiene ejecución → EXECUTED`);
    return { status: ActivityStatus.EXECUTED, execution: { source: chosen, synthesized: isStubExecution(chosen) }, warnings };
  }
  if (state === 'done') {
    const d = (actividad.detalles ?? {}) as Record<string, unknown>;
    if (toDate(d.fecha_ejecucion)) {
      warnings.push('completada sin documento de ejecución (cerrada en el lugar) → EXECUTED con sus propias líneas');
      return { status: ActivityStatus.EXECUTED, execution: { source: actividad, synthesized: true }, warnings };
    }
    warnings.push('completada SIN ejecución ni fecha de ejecución → se importa SCHEDULED (ejecutarla o corregirla en la app)');
    return { status: ActivityStatus.SCHEDULED, execution: null, warnings };
  }
  if (state === 'planned') return { status: ActivityStatus.PLANNED, execution: null, warnings };
  if (state === 'unknown') warnings.push(`estado "${str(actividad.estado)}" desconocido → SCHEDULED`);
  return { status: ActivityStatus.SCHEDULED, execution: null, warnings };
}

// ── References ───────────────────────────────────────────────────────────────

/** Lot id of a labor: `lote_uuid → loteUuid → loteId → lote.id/uuid`. */
export const lotRef = (doc: CouchDoc): string | null => {
  const lote = doc.lote as Record<string, unknown> | undefined;
  return text(first(doc.lote_uuid, doc.loteUuid, doc.loteId, lote?.id, (lote?.properties as Record<string, unknown> | undefined)?.uuid));
};

/** Campaign reference of a labor: the snapshot `campaña` (or `campana`) else `campanaId` / `campaignId`. */
export const campaignRef = (doc: CouchDoc): unknown => {
  const snap = doc['campaña'] ?? doc.campana ?? doc.campaign;
  if (snap && typeof snap === 'object') return snap;
  return first(doc.campanaId, doc.campaignId, snap);
};

/** Account of a labor: the root `accountId` is junk in planned docs ("ffdfs"), the snapshot's is real. */
export const accountRef = (doc: CouchDoc): string | null => {
  const snap = doc['campaña'] as Record<string, unknown> | undefined;
  return text(snap?.accountId) ?? null;
};

/** Date of a labor: tentative date, else `fecha`, else the yyyy-MM-dd / YYYYMMDD in its `_id`. */
export function activityDate(doc: CouchDoc): Date | null {
  const d = (doc.detalles ?? {}) as Record<string, unknown>;
  const direct = dayOf(first(d.fecha_ejecucion_tentativa, doc.fecha, d.fecha));
  if (direct) return direct;
  const m = /^[a-z]+:(\d{4}-\d{2}-\d{2}|\d{8})/.exec(doc._id);
  return m ? dayOf(m[1].length === 8 ? `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}` : m[1]) : null;
}

/** Resolves legacy references (embedded objects or ids) to PostgreSQL ids of the account. */
export interface Refs {
  input(ref: unknown): string | null;
  deposit(ref: unknown): string | null;
  entity(ref: unknown): string | null;
  laborService(ref: unknown): string | null;
  vehicle(ref: unknown): string | null;
}

// ── Lines ────────────────────────────────────────────────────────────────────

export interface SupplyLine {
  position: number;
  inputId: string;
  dosePerHa: Decimal;
  totalQuantity: Decimal;
  hectares: number | null;
  unitPrice: number | null;
  totalCost: Decimal;
  depositId: string | null;
  location: string | null;
  lotNumber: string | null;
}

const entityLabel = (v: unknown) =>
  v && typeof v === 'object'
    ? str(first((v as CouchDoc).nombreCompleto, (v as CouchDoc).razonSocial, (v as CouchDoc).name, (v as CouchDoc).nombre, (v as CouchDoc)._id))
    : str(v);

/**
 * Supply lines (`detalles.dosis[]` of labors and executions, `planlinsumo:` docs). Dose per ha:
 * `dosificacion → dosis → total / ha`; total: `total → totalCantidad → dose × ha` (supplyDose.ts).
 * A line whose input is not imported, or without any quantity, is dropped and reported.
 */
export function supplyLines(raw: unknown, activityHa: number | null, refs: Refs): { lines: SupplyLine[]; dropped: string[] } {
  const lines: SupplyLine[] = [];
  const dropped: string[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const l = item as Record<string, unknown>;
    const insumo = first(l.insumo, l.selectedOption, l.insumoId);
    const name = insumo && typeof insumo === 'object' ? str(first((insumo as CouchDoc).name, (insumo as CouchDoc).marca_comercial, (insumo as CouchDoc)._id)) : str(insumo);
    const inputId = refs.input(insumo);
    if (!inputId) {
      dropped.push(`insumo "${name || '?'}" no importado`);
      continue;
    }
    const hectares = num(first(l.hectareas, l.hectares)) ?? activityHa;
    const total = num(first(l.total, l.totalCantidad));
    let dose = num(first(l.dosificacion, l.dosis));
    if (dose === null && total !== null && hectares) dose = total / hectares;
    if (dose === null && total === null) {
      dropped.push(`insumo "${name}" sin dosis ni total`);
      continue;
    }
    const unitPrice = num(first(l.precio_estimado, l.precioUnitario, l.precio_real, l.precio)) || null;
    const amounts = supplyAmounts({ dosePerHa: dose ?? 0, totalQuantity: total, hectares, unitPrice }, activityHa);
    lines.push({
      position: lines.length,
      inputId,
      dosePerHa: new Prisma.Decimal(dose ?? 0),
      totalQuantity: amounts.totalQuantity,
      hectares,
      unitPrice,
      totalCost: amounts.totalCost,
      depositId: refs.deposit(first(l.deposito, l.depositoId, l.deposito_origen)),
      location: text(l.ubicacion),
      lotNumber: text(first(l.nro_lote, l.nroLote, l.nroLot)),
    });
  }
  return { lines, dropped };
}

export interface ServiceLine {
  position: number;
  laborServiceId: string | null;
  description: string | null;
  contractorId: string | null;
  units: Decimal;
  unitPrice: Decimal;
  totalCost: Decimal;
  comment: string | null;
}

/** Service lines (`detalles.servicios[]`, `planlabor:`); an unknown service keeps its name as text. */
export function serviceLines(raw: unknown, activityHa: number | null, refs: Refs, fallbackContractor?: unknown): ServiceLine[] {
  const out: ServiceLine[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const l = item as Record<string, unknown>;
    const servicio = first(l.servicio, l.laborId !== 'default-labor' ? l.laborId : null);
    const name = text(
      servicio && typeof servicio === 'object' ? first((servicio as CouchDoc).service, (servicio as CouchDoc).description) : first(l.laborNombre, servicio),
    );
    const laborServiceId = refs.laborService(servicio);
    const units = num(first(l.unidades, l.units)) ?? activityHa ?? 0;
    const unitPrice = num(first(l.precio_unidad, l.costoPorHectarea, l.unitPrice)) ?? 0;
    if (!laborServiceId && !name) continue;
    const contractor = first(l.contratista, fallbackContractor);
    out.push({
      position: out.length,
      laborServiceId,
      description: laborServiceId ? null : name,
      contractorId: refs.entity(contractor),
      units: new Prisma.Decimal(units),
      unitPrice: new Prisma.Decimal(unitPrice),
      totalCost: serviceCost({ units, unitPrice }),
      comment: text(first(l.comentario, l.comment)),
    });
  }
  return out;
}

/** Machinery lines (`detalles.vehiculos[]`): `vehiculoId` is the vehicles `_id`. */
export function vehicleLines(raw: unknown, refs: Refs): { position: number; vehicleId: string; hours: number | null }[] {
  const out: { position: number; vehicleId: string; hours: number | null }[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const l = item as Record<string, unknown>;
    const vehicleId = refs.vehicle(first(l.vehiculoId, l.vehicleId, l._id));
    if (vehicleId) out.push({ position: out.length, vehicleId, hours: num(first(l.horas, l.hours)) });
  }
  return out;
}

export const sumCost = (costs: Decimal[]) => costs.reduce((s, c) => s.plus(c), new Prisma.Decimal(0));

// ── Labor header ─────────────────────────────────────────────────────────────

export function activityHeader(doc: CouchDoc, refs: Refs) {
  const d = (doc.detalles ?? {}) as Record<string, unknown>;
  const c = (doc.condiciones ?? {}) as Record<string, unknown>;
  const contractor = first(d.contratista, refId(doc.contratista) ? doc.contratista : null);
  return {
    hectares: num(first(d.hectareas, d.superficie, doc.area)),
    contractorId: refs.entity(contractor),
    contractorName: contractor ? entityLabel(contractor) : null,
    engineerId: refs.entity(first(d.business, doc.ingeniero)),
    comment: text(first(doc.comentario, doc.comentarios)),
    estimatedYield: num(first(d.rinde_estimado, doc.rendimientoEstimado)),
    estimatedYieldTotal: num(first(d.rinde_estimado_total, doc.rendimientoEstimadoTotal)),
    fertilization: typeof first(d.fertilizacion, doc.fertilizacion) === 'boolean' ? (first(d.fertilizacion, doc.fertilizacion) as boolean) : null,
    phytosanitary: typeof first(d.fitosanitaria, doc.fitosanitaria) === 'boolean' ? (first(d.fitosanitaria, doc.fitosanitaria) as boolean) : null,
    temperatureMin: num(c.temperatura_min),
    temperatureMax: num(c.temperatura_max),
    humidityMin: num(c.humedad_min),
    humidityMax: num(c.humedad_max),
    windMin: num(c.velocidad_min),
    windMax: num(c.velocidad_max),
  };
}

/** Sowing details (`detalles.*` in labors, camelCase in planned ones); null when there is nothing. */
export function sowingDetail(doc: CouchDoc) {
  const d = (doc.detalles ?? {}) as Record<string, unknown>;
  const out = {
    seedWeight1000: num(first(d.peso_1000, doc.peso1000)),
    targetDensity: num(first(d.densidad_objetivo, doc.densidadObjetivo)),
    rowSpacing: num(first(d.distancia, doc.distancia)),
    sowingType: text(first(d.tipo_siembra, doc.tipoSiembra)),
    depth: num(first(d.profundidad, doc.profundidad)),
  };
  return Object.values(out).some((v) => v !== null) ? out : null;
}

/**
 * Harvest data of an execution. `rinde_obtenido` is t/ha (the ES screen enters qq/ha and stores ÷10,
 * PT enters sacks and stores ×60/1000); kg = t/ha × ha × 1000, as the API's harvestKg.
 */
export function harvestData(execution: CouchDoc, hectares: number | null, refs: Refs) {
  const d = (execution.detalles ?? {}) as Record<string, unknown>;
  const harvestYield = num(d.rinde_obtenido);
  const harvestDepositId = refs.deposit(d.deposito);
  const harvestKg = harvestYield !== null && hectares ? Math.round(harvestYield * hectares * 1000 * 10000) / 10000 : null;
  return { harvestYield, harvestKg, harvestDepositId, missing: harvestYield === null || !hectares || !harvestDepositId };
}

// ── Cycles ───────────────────────────────────────────────────────────────────

export const currencyOperation = (v: unknown): CurrencyOperation | null =>
  norm(v).startsWith('multipl') ? CurrencyOperation.MULTIPLY : norm(v).startsWith('divid') ? CurrencyOperation.DIVIDE : null;

/** Valuation of a `ciclo:` (useAnnualPlanValorization): prices by legacy input / labor id. */
export function cycleValuation(doc: CouchDoc) {
  const prices = (v: unknown) =>
    Object.entries(v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
      .map(([ref, price]) => ({ ref, price: num(price) }))
      .filter((p): p is { ref: string; price: number } => p.price !== null && p.ref !== 'default-labor');
  return {
    // qq/ha as the screen stores it (the new screen keeps the same unit).
    historicalYield: num(doc.rindeHistorico),
    futurePrice: num(doc.cotizFutCer),
    alternativeCurrency: text(doc.monedaAlterId),
    alternativeRate: num(doc.cotizMonAlt),
    alternativeOperation: currencyOperation(doc.operacMonAlt),
    isValued: doc.valorizada === true,
    supplyPrices: prices(doc.valorizacionInsumos),
    servicePrices: prices(doc.valorizacionServicios),
  };
}

export interface CycleSlot {
  id: string;
  campaignId: string;
  lotId: string;
  zafra: string;
  cropId: string | null;
  startDate: Date | null;
  endDate: Date | null;
  hasHarvest: boolean;
}

/**
 * The cycle a legacy labor goes to, with the API's rule (pickCycle of findOrCreateWithin): same
 * campaign + lot + zafra + crop, the one whose dates hold the labor, else the oldest. A HARVEST
 * cannot go to a cycle that already has one (one harvest per cycle): it takes another candidate or
 * null (the caller creates a new cycle without dates, which never overlaps).
 */
export function pickCycleFor(
  cycles: CycleSlot[],
  key: { campaignId: string; lotId: string; zafra: string; cropId: string | null },
  date: Date | null,
  type: ActivityType,
): CycleSlot | null {
  const same = cycles.filter(
    (c) => c.campaignId === key.campaignId && c.lotId === key.lotId && c.zafra === key.zafra && c.cropId === key.cropId,
  );
  const usable = type === ActivityType.HARVEST ? same.filter((c) => !c.hasHarvest) : same;
  const holds = (c: CycleSlot) => !!date && (!c.startDate || c.startDate <= date) && (!c.endDate || date <= c.endDate);
  return usable.find(holds) ?? usable[0] ?? null;
}
