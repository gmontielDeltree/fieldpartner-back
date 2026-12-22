/**
 * One-off import of the annual plan and the labors of the CouchDB `fields` database (KAN-76 model).
 * Order: LAST — after accounts, fields, campaigns and catalogs (it points at lots, campaigns, inputs,
 * deposits, third parties, labor services and vehicles).
 *
 *   ciclo:          → crop_cycles (+ valuation: crop_cycle_supply_prices / _service_prices)
 *   planactividad:  → activities PLANNED, inPlan (+ lines from planlinsumo: / planlabor:)
 *                     a plan already turned into a labor (`ejecutada` + `ejecucionId`) is NOT a second
 *                     row: its labor goes to the plan's cycle with inPlan = true (one row per labor).
 *   actividad:      → activities SCHEDULED / EXECUTED (+ supplies, services, vehicles, sowing details)
 *   ejecucion:      → activity_executions (+ lines), matched by `actividad_uuid`
 *   tipo nota / analisis_suelo → NOT here (field notes / soil analyses: pending importer, reported).
 *
 * State rules (decideStatus in scripts/lib/couchdb-activities.mapping.ts, docs/migracion-de-datos.md):
 * every labor lands in a state of the API's state machine and coherent with its children.
 * Stock starts from zero (CLAUDE.md § Stock): imported executions move NO stock (stockAmount 0) and
 * SCHEDULED labors get no withdrawal order (it is created when the user edits or reschedules them).
 *
 * Usage: COUCHDB_URL=… npm run import:couch-activities [-- --apply] [-- --account=<id> [--into=<id>]]
 * Conventions (dry run, one transaction per account, idempotent): scripts/lib/couchdb-import.ts.
 */
import { ActivityStatus, ActivityType, Prisma, PrismaClient } from '@prisma/client';
import { CouchDoc, dayOf, first, PgCrop, refId, resolveCrop, stableId, str, text, toDate } from './lib/couchdb-common.mapping';
import { CampaignIndex, matchZafra } from './lib/couchdb-campaigns.mapping';
import {
  accountRef,
  activityDate,
  activityHeader,
  activityType,
  campaignRef,
  CycleSlot,
  cycleValuation,
  decideStatus,
  executionsByActivity,
  harvestData,
  lotRef,
  pickCycleFor,
  Refs,
  serviceLines,
  sowingDetail,
  sumCost,
  supplyLines,
  vehicleLines,
} from './lib/couchdb-activities.mapping';
import { accountsToImport, fetchAll, finish, inTransaction, INTO_ACCOUNT, ONLY_ACCOUNT, printMode, Report, Tx } from './lib/couchdb-import';

const prisma = new PrismaClient();

interface PgLot {
  id: string;
  fieldId: string;
  layoutId: string;
  legacyId: string | null;
  legacyUuid: string | null;
}

/** Ids of what the catalogs import wrote for this account (stableId of the legacy `_id`). */
async function buildRefs(tx: Tx, accountId: string): Promise<Refs> {
  const ids = async (rows: Promise<{ id: string }[]>) => new Set((await rows).map((r) => r.id));
  const inputs = await ids(tx.input.findMany({ where: { OR: [{ accountId }, { accountId: null }] }, select: { id: true } }));
  const deposits = await ids(tx.deposit.findMany({ where: { accountId }, select: { id: true } }));
  const entities = await ids(tx.socialEntity.findMany({ where: { accountId }, select: { id: true } }));
  const services = await ids(tx.laborService.findMany({ where: { accountId }, select: { id: true } }));
  const vehicles = await ids(tx.vehicle.findMany({ where: { accountId }, select: { id: true } }));
  const lookup = (kind: string, set: Set<string>, platform = false) => (ref: unknown) => {
    const id = refId(ref);
    if (!id) return null;
    for (const candidate of [stableId(kind, accountId, id), ...(platform ? [stableId(kind, 'platform', id)] : [])]) {
      if (set.has(candidate)) return candidate;
    }
    return null;
  };
  return {
    input: lookup('input', inputs, true),
    deposit: lookup('deposit', deposits),
    entity: lookup('social-entity', entities),
    laborService: lookup('labor-service', services),
    vehicle: lookup('vehicle', vehicles),
  };
}

async function main() {
  const prefixes = ['ciclo:', 'planactividad:', 'planlinsumo:', 'planlabor:', 'actividad:', 'ejecucion:'] as const;
  const [cycles, plans, planSupplies, planServices, labors, executions] = await Promise.all(
    prefixes.map((prefix) => fetchAll('fields', { prefix })),
  );
  const [campaigns, couchCropsList] = await Promise.all([fetchAll('campaigns'), fetchAll('crops', { optional: true })]);
  console.log(
    `CouchDB: ${cycles.length} ciclos, ${plans.length} planactividades (${planSupplies.length} insumos, ${planServices.length} labores), ` +
      `${labors.length} actividades, ${executions.length} ejecuciones, ${campaigns.length} campañas`,
  );
  printMode();
  const couchCrops = new Map(couchCropsList.map((c) => [c._id, c]));
  const pgCrops: PgCrop[] = await prisma.crop.findMany({ select: { id: true, descriptionES: true, descriptionPT: true, descriptionEN: true } });

  // ── Which account each document belongs to ─────────────────────────────
  // Labors have no root accountId; planned docs carry junk ("ffdfs"). The campaign decides.
  const campaignById = new Map(campaigns.map((c) => [c._id, c]));
  const campaignByCode = new Map<string, CouchDoc[]>();
  for (const c of campaigns) for (const k of [str(c.campaignId)].filter(Boolean)) campaignByCode.set(k, [...(campaignByCode.get(k) ?? []), c]);
  const accountOfCampaignRef = (ref: unknown): string | null => {
    const keys = ref && typeof ref === 'object' ? [(ref as CouchDoc)._id, (ref as CouchDoc).campaignId] : [ref];
    for (const k of keys.map(str).filter(Boolean)) {
      const hit = campaignById.get(k) ?? (campaignByCode.get(k)?.length === 1 ? campaignByCode.get(k)![0] : undefined);
      if (hit) return str(hit.accountId);
    }
    return null;
  };
  // Last resort (Lit-era labors name the campaign by name and have no account): the account whose
  // imported lots carry that legacy lot id, when only one does.
  const pgToCouch = (pgId: string) => (INTO_ACCOUNT && pgId === INTO_ACCOUNT ? ONLY_ACCOUNT ?? pgId : pgId);
  const lotAccounts = new Map<string, Set<string>>();
  for (const l of await prisma.lot.findMany({ select: { legacyId: true, legacyUuid: true, field: { select: { accountId: true } } } })) {
    for (const k of [l.legacyId, l.legacyUuid].filter((v): v is string => Boolean(v))) {
      lotAccounts.set(k, new Set([...(lotAccounts.get(k) ?? []), pgToCouch(l.field.accountId)]));
    }
  }
  const accountOfLot = (ref: string | null) => {
    const set = ref ? lotAccounts.get(ref) : undefined;
    return set?.size === 1 ? [...set][0] : null;
  };
  const cycleAccount = new Map<string, string>();
  for (const c of cycles) {
    const acc = accountOfCampaignRef(c.campanaId) ?? text(c.accountId) ?? accountOfLot(text(c.loteId));
    if (acc) cycleAccount.set(c._id, acc);
  }
  const accountOf = (doc: CouchDoc): string | null => {
    if (doc._id.startsWith('planactividad:')) return cycleAccount.get(str(doc.cicloId)) ?? accountOfCampaignRef(doc.campanaId) ?? accountOfLot(text(doc.loteId));
    return accountRef(doc) ?? accountOfCampaignRef(campaignRef(doc)) ?? accountOfLot(lotRef(doc));
  };
  const unattributed = [...cycles, ...plans, ...labors].filter((d) => !(d._id.startsWith('ciclo:') ? cycleAccount.get(d._id) : accountOf(d)));
  if (unattributed.length) {
    console.log(`⚠ ${unattributed.length} documentos sin cuenta reconocible (su campaña no existe) → no se importan:`);
    for (const d of unattributed.slice(0, 20)) console.log(`    ${d._id}`);
    console.log('');
  }
  const execByActivity = executionsByActivity(executions);
  const laborUuids = new Set(labors.map((l) => str(l.uuid)));
  const orphanExecutions = executions.filter((e) => !laborUuids.has(str(e.actividad_uuid)));
  if (orphanExecutions.length) console.log(`⚠ ${orphanExecutions.length} ejecuciones sin su actividad → no se importan\n`);

  const total = new Report();
  let failed = 0;
  const couchIds = [...cycleAccount.values(), ...[...plans, ...labors].map((d) => accountOf(d) ?? '')];
  for (const { couchId, pgId: accountId } of await accountsToImport(prisma, couchIds)) {
    const myCycles = cycles.filter((c) => cycleAccount.get(c._id) === couchId).sort((a, b) => a._id.localeCompare(b._id));
    const myPlans = plans.filter((d) => accountOf(d) === couchId).sort((a, b) => a._id.localeCompare(b._id));
    const myLabors = labors.filter((d) => accountOf(d) === couchId).sort((a, b) => a._id.localeCompare(b._id));
    const header = `Cuenta ${couchId}${INTO_ACCOUNT ? ` → ${accountId}` : ''}: ${myCycles.length} ciclos, ${myPlans.length} planes, ${myLabors.length} labores`;
    const ok = await inTransaction(prisma, header, total, async (tx, report) => {
      const refs = await buildRefs(tx, accountId);
      const index = new CampaignIndex(campaigns.filter((c) => str(c.accountId) === couchId));
      const pgCampaigns = new Map(
        (await tx.campaign.findMany({ where: { accountId }, select: { id: true, zafras: true, lotLayoutId: true } })).map((c) => [c.id, c]),
      );
      const lots: PgLot[] = await tx.lot.findMany({
        where: { field: { accountId }, archivedAt: null },
        select: { id: true, fieldId: true, layoutId: true, legacyId: true, legacyUuid: true },
      });

      /** Campaign (PostgreSQL) of a legacy reference. */
      const campaignOf = (ref: unknown) => {
        const hit = index.resolve(ref);
        const pg = hit.campaign ? pgCampaigns.get(stableId('campaign', accountId, hit.campaign._id)) : undefined;
        return pg ? { campaign: pg, why: null } : { campaign: null, why: hit.why ?? 'campaña no importada (correr import:couch-campaigns)' };
      };
      /** Lot of the campaign's layout for a legacy lot id (feature id or properties.uuid). */
      const lotOf = (ref: string | null, layoutId: string) => {
        if (!ref) return null;
        const inLayout = lots.filter((l) => l.layoutId === layoutId);
        return inLayout.find((l) => l.legacyId === ref) ?? inLayout.find((l) => l.legacyUuid === ref) ?? null;
      };

      // ── Cycles ───────────────────────────────────────────────────────────
      const slots: CycleSlot[] = [];
      const cycleIdOfLegacy = new Map<string, string>();
      for (const doc of myCycles) {
        const label = `ciclo ${doc._id}`;
        const { campaign, why } = campaignOf(doc.campanaId);
        if (!campaign) {
          report.skipped('ciclos', `${label}: ${why}`);
          continue;
        }
        const lot = lotOf(text(doc.loteId), campaign.lotLayoutId);
        if (!lot) {
          report.skipped('ciclos', `${label}: lote ${str(doc.loteId)} no está en el layout de la campaña`);
          continue;
        }
        const z = matchZafra(doc.zafra, campaign.zafras);
        if (z.unknown) report.warn(`${label}: zafra "${z.unknown}" no es de la campaña → sin zafra`);
        const crop = doc.cultivoId ? resolveCrop(doc.cultivoId, couchCrops, pgCrops) : null;
        if (doc.cultivoId && !crop) report.warn(`${label}: cultivo ${str(doc.cultivoId)} no está en el catálogo → sin cultivo`);
        let startDate = dayOf(doc.fechaInicio);
        let endDate = dayOf(doc.fechaFin);
        if (startDate && endDate && startDate > endDate) [startDate, endDate] = [endDate, startDate];
        const id = stableId('cycle', accountId, doc._id);
        const clash = slots.find((s) => s.lotId === lot.id && s.campaignId === campaign.id && s.startDate && s.endDate && startDate && endDate && s.startDate <= endDate && startDate <= s.endDate);
        if (clash) {
          report.warn(`${label}: sus fechas se superponen con otro ciclo del lote → se importa sin fechas (el back no permite superposiciones)`);
          startDate = endDate = null;
        }
        const v = cycleValuation(doc);
        const data = {
          campaignId: campaign.id,
          lotId: lot.id,
          zafra: z.zafra,
          cropId: crop?.id ?? null,
          startDate,
          endDate,
          historicalYield: v.historicalYield,
          futurePrice: v.futurePrice,
          alternativeCurrency: v.alternativeCurrency,
          alternativeRate: v.alternativeRate,
          alternativeOperation: v.alternativeOperation,
          isValued: v.isValued,
        };
        const existed = Boolean(await tx.cropCycle.findUnique({ where: { id }, select: { id: true } }));
        await tx.cropCycle.upsert({ where: { id }, create: { id, accountId, ...data }, update: data });
        report.saved('ciclos', existed);
        await tx.cropCycleSupplyPrice.deleteMany({ where: { cycleId: id } });
        await tx.cropCycleServicePrice.deleteMany({ where: { cycleId: id } });
        const supplyPrices = new Map(v.supplyPrices.map((p) => [refs.input(p.ref), p.price]).filter((e): e is [string, number] => Boolean(e[0])));
        const servicePrices = new Map(v.servicePrices.map((p) => [refs.laborService(p.ref), p.price]).filter((e): e is [string, number] => Boolean(e[0])));
        if (supplyPrices.size) await tx.cropCycleSupplyPrice.createMany({ data: [...supplyPrices].map(([inputId, unitPrice]) => ({ cycleId: id, inputId, unitPrice })) });
        if (servicePrices.size) await tx.cropCycleServicePrice.createMany({ data: [...servicePrices].map(([laborServiceId, unitPrice]) => ({ cycleId: id, laborServiceId, unitPrice })) });
        slots.push({ id, ...data, hasHarvest: false });
        cycleIdOfLegacy.set(doc._id, id);
      }

      /** A dateless cycle for labors outside the plan (findOrCreateWithin), unique per keys + n. */
      const newCycle = async (key: { campaignId: string; lotId: string; zafra: string; cropId: string | null }) => {
        for (let n = 1; ; n++) {
          const id = stableId('cycle-auto', accountId, key.campaignId, key.lotId, key.zafra, key.cropId ?? '', String(n));
          if (slots.some((s) => s.id === id)) continue;
          const existed = Boolean(await tx.cropCycle.findUnique({ where: { id }, select: { id: true } }));
          if (!existed) await tx.cropCycle.create({ data: { id, accountId, ...key, startDate: null, endDate: null } });
          report.saved('ciclos (creados para labores sin plan)', existed);
          const slot: CycleSlot = { id, ...key, startDate: null, endDate: null, hasHarvest: false };
          slots.push(slot);
          return slot;
        }
      };

      /** Writes one labor with its lines (and its execution), replacing whatever a previous run left. */
      const writeActivity = async (
        id: string,
        cycle: CycleSlot,
        type: ActivityType,
        status: ActivityStatus,
        inPlan: boolean,
        date: Date,
        doc: CouchDoc,
        lines: { supplies: unknown; services: unknown; vehicles: unknown },
        label: string,
      ) => {
        const h = activityHeader(doc, refs);
        if (h.contractorName && !h.contractorId) report.warn(`${label}: contratista "${h.contractorName}" no importado → sin contratista`);
        const sup = supplyLines(lines.supplies, h.hectares, refs);
        sup.dropped.forEach((d) => report.warn(`${label}: línea de insumo omitida (${d})`));
        const ser = serviceLines(lines.services, h.hectares, refs, (doc.detalles as CouchDoc | undefined)?.contratista ?? doc.contratista);
        const veh = vehicleLines(lines.vehicles, refs);
        const { contractorName: _omit, ...header } = h;
        void _omit;
        const data = {
          cycleId: cycle.id,
          type,
          status,
          inPlan,
          date,
          ...header,
          totalCost: sumCost([...sup.lines.map((l) => l.totalCost), ...ser.map((l) => l.totalCost)]),
          withdrawalOrderId: null,
        };
        const prev = await tx.activity.findUnique({ where: { id }, select: { id: true } });
        if (prev) {
          await tx.activityExecution.deleteMany({ where: { activityId: id } });
          await tx.activitySupply.deleteMany({ where: { activityId: id } });
          await tx.activityService.deleteMany({ where: { activityId: id } });
          await tx.activityVehicle.deleteMany({ where: { activityId: id } });
          await tx.activitySowingDetail.deleteMany({ where: { activityId: id } });
        }
        await tx.activity.upsert({ where: { id }, create: { id, accountId, ...data }, update: data });
        report.saved(`labores ${status}`, Boolean(prev));
        if (sup.lines.length) await tx.activitySupply.createMany({ data: sup.lines.map((l) => ({ ...l, activityId: id })) });
        if (ser.length) await tx.activityService.createMany({ data: ser.map((l) => ({ ...l, activityId: id })) });
        if (veh.length) await tx.activityVehicle.createMany({ data: veh.map((l) => ({ ...l, activityId: id })) });
        const sowing = type === ActivityType.SOWING ? sowingDetail(doc) : null;
        if (sowing) await tx.activitySowingDetail.create({ data: { activityId: id, ...sowing } });
        if (type === ActivityType.HARVEST) cycle.hasHarvest = true;
        return { hectares: h.hectares, existed: Boolean(prev) };
      };

      /** Cycle of a labor: the given one, else the API rule; a second harvest gets its own cycle. */
      const placeIn = async (
        preferred: CycleSlot | undefined,
        key: { campaignId: string; lotId: string; zafra: string; cropId: string | null },
        date: Date,
        type: ActivityType,
        label: string,
      ) => {
        if (preferred && !(type === ActivityType.HARVEST && preferred.hasHarvest)) return preferred;
        if (preferred) report.warn(`${label}: su ciclo ya tiene una cosecha → va a otro ciclo (una cosecha por ciclo)`);
        return pickCycleFor(slots, key, date, type) ?? (await newCycle(key));
      };

      // ── Planned labors (annual plan) ─────────────────────────────────────
      const planOfLabor = new Map<string, CycleSlot>(); // actividad _id → cycle of its plan
      for (const plan of myPlans) {
        const label = `plan ${plan._id}`;
        const cycle = slots.find((s) => s.id === cycleIdOfLegacy.get(str(plan.cicloId)));
        if (plan.ejecutada === true && text(plan.ejecucionId)) {
          if (cycle) planOfLabor.set(str(plan.ejecucionId), cycle);
          continue; // the labor itself is the row (one row per labor)
        }
        const type = activityType(plan.tipo);
        if (!type || type === 'FIELD_NOTE' || type === 'SOIL_ANALYSIS') {
          report.skipped('labores PLANNED', `${label}: tipo "${str(plan.tipo)}"`);
          continue;
        }
        if (!cycle) {
          report.skipped('labores PLANNED', `${label}: su ciclo ${str(plan.cicloId)} no se importó`);
          continue;
        }
        const date = activityDate(plan) ?? cycle.startDate;
        if (!date) {
          report.skipped('labores PLANNED', `${label}: sin fecha`);
          continue;
        }
        const lineIds = new Set([...(Array.isArray(plan.insumosLineasIds) ? plan.insumosLineasIds : []), ...(Array.isArray(plan.laboresLineasIds) ? plan.laboresLineasIds : [])].map(str));
        const linesOf = (docs: CouchDoc[]) => docs.filter((l) => lineIds.has(l._id) || str(l.actividadId) === plan._id);
        const target = await placeIn(cycle, cycle, date, type, label);
        await writeActivity(stableId('activity', accountId, plan._id), target, type, ActivityStatus.PLANNED, true, date, { ...plan, detalles: { hectareas: plan.area } }, {
          supplies: linesOf(planSupplies),
          services: linesOf(planServices),
          vehicles: [],
        }, label);
      }

      // ── Labors (agenda) and their executions ─────────────────────────────
      let otherModule = 0;
      for (const doc of myLabors) {
        const label = `labor ${doc._id}`;
        const type = activityType(doc.tipo);
        if (type === 'FIELD_NOTE' || type === 'SOIL_ANALYSIS') {
          otherModule++;
          continue;
        }
        if (!type) {
          report.skipped('labores', `${label}: tipo "${str(doc.tipo)}" desconocido`);
          continue;
        }
        const { campaign, why } = campaignOf(campaignRef(doc));
        if (!campaign) {
          report.skipped('labores', `${label}: ${why}`);
          continue;
        }
        const lot = lotOf(lotRef(doc), campaign.lotLayoutId);
        if (!lot) {
          report.skipped('labores', `${label}: lote ${lotRef(doc) ?? '(sin lote)'} no está en el layout de la campaña`);
          continue;
        }
        const date = activityDate(doc);
        if (!date) {
          report.skipped('labores', `${label}: sin fecha`);
          continue;
        }
        const d = (doc.detalles ?? {}) as CouchDoc;
        const z = matchZafra(first(d.zafra, doc.zafra), campaign.zafras);
        if (z.unknown) report.warn(`${label}: zafra "${z.unknown}" no es de la campaña → sin zafra`);
        const crop = d.cultivo ? resolveCrop(d.cultivo, couchCrops, pgCrops) : null;
        if (d.cultivo && !crop) report.warn(`${label}: cultivo no está en el catálogo → sin cultivo`);

        const decision = decideStatus(doc, execByActivity.get(str(doc.uuid)) ?? []);
        decision.warnings.forEach((w) => report.warn(`${label}: ${w}`));
        const planCycle = planOfLabor.get(doc._id);
        const fromPlan = planOfLabor.has(doc._id) || Boolean(text(doc.sourcePlanActividadId));
        const key = { campaignId: campaign.id, lotId: lot.id, zafra: z.zafra, cropId: crop?.id ?? null };
        const cycle = await placeIn(planCycle, key, date, type, label);
        const status = decision.status;
        const id = stableId('activity', accountId, doc._id);
        const { hectares, existed } = await writeActivity(id, cycle, type, status, fromPlan || status === ActivityStatus.PLANNED, date, doc, {
          supplies: d.dosis,
          services: d.servicios,
          vehicles: d.vehiculos,
        }, label);

        if (decision.execution) {
          const src = decision.execution.synthesized ? doc : decision.execution.source;
          const ed = (src.detalles ?? {}) as CouchDoc;
          const execDoc = decision.execution.source;
          const eh = activityHeader(src, refs);
          const execHa = eh.hectares ?? hectares;
          const sup = supplyLines(ed.dosis, execHa, refs);
          const withDeposit = sup.lines.filter((l) => l.depositId);
          if (withDeposit.length < sup.lines.length) {
            report.warn(`${label}: ${sup.lines.length - withDeposit.length} insumos ejecutados sin depósito → fuera de la ejecución (el back exige depósito)`);
          }
          const ser = serviceLines(ed.servicios, execHa, refs, ed.contratista ?? src.contratista);
          const veh = vehicleLines(ed.vehiculos, refs);
          const harvest = type === ActivityType.HARVEST ? harvestData(execDoc === doc ? doc : execDoc, execHa, refs) : null;
          if (harvest?.missing) report.warn(`${label}: cosecha sin rinde, hectáreas o depósito completos → se importa con lo que hay`);
          const execDate = dayOf((execDoc.detalles as CouchDoc | undefined)?.fecha_ejecucion) ?? date;
          const { contractorName: _o, estimatedYield: _a, estimatedYieldTotal: _b, fertilization: _c, phytosanitary: _d, ...eHeader } = eh;
          void [_o, _a, _b, _c, _d];
          await tx.activityExecution.create({
            data: {
              id: stableId('execution', accountId, execDoc._id),
              accountId,
              activityId: id,
              date: execDate,
              startTime: toDate(ed.fecha_hora_inicio),
              endTime: toDate(ed.fecha_hora_fin),
              ...eHeader,
              hectares: execHa,
              harvestYield: harvest?.harvestYield ?? null,
              harvestKg: harvest?.harvestKg ?? null,
              harvestDepositId: harvest?.harvestDepositId ?? null,
              totalCost: sumCost([...withDeposit.map((l) => l.totalCost), ...ser.map((l) => l.totalCost)]),
              quick: false,
              supplies: {
                create: withDeposit.map(({ hectares: _h, ...l }, position) => ({ ...l, position, depositId: l.depositId!, stockAmount: new Prisma.Decimal(0) })),
              },
              services: { create: ser },
              vehicles: { create: veh },
            },
          });
          report.saved('ejecuciones', existed);
        }
      }
      if (otherModule) report.warn(`${otherModule} recorridas / análisis de suelo (tipo nota / analisis_suelo) no se importan acá: falta su importador`);
      const planned = slots.length;
      report.info(`${planned} ciclos en total; las ejecuciones importadas no mueven stock (arranca de cero)`);
    });
    if (!ok) failed++;
  }
  if (ONLY_ACCOUNT && !couchIds.includes(ONLY_ACCOUNT)) console.log(`La cuenta ${ONLY_ACCOUNT} no tiene labores en CouchDB.`);
  finish(total, failed);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
