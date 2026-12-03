/**
 * One-off import of the account catalogs from CouchDB into PostgreSQL. Order: after
 * import:couch-accounts, import:couch-fields and import:couch-campaigns (contracts point at campaigns,
 * productive units at fields); before import:couch-activities (labors point at all of these).
 *
 *   supplies (isDefault, no accountId)     → inputs of the platform (accountId null), own transaction
 *   deposits (+ locations)                 → deposits, deposit_locations
 *   labors-services                        → labor_services
 *   origins-destinations                   → origin_destinations
 *   costs-expenses (GLOBAL in CouchDB)     → cost_expenses of EVERY imported account (per account now, KAN-72)
 *   social-entities (+ categories db)      → social_entities (categories as entity_categories codes)
 *   vehicles (+ the names they use)        → vehicles (+ maintenances, specifications), vehicle_types
 *   supplies of the account                → inputs
 *   companies                              → companies
 *   corporate-contract + companies-by-contract → corporate_contracts (+ companies)
 *   productive-units + fields-by-product-unit  → productive_units (+ fields)
 *
 * Usage: COUCHDB_URL=… npm run import:couch-catalogs [-- --apply] [-- --account=<id> [--into=<id>]]
 * Conventions (dry run, one transaction per account, idempotent): scripts/lib/couchdb-import.ts.
 *
 * Business keys unique per account (CUIT, document, patent, cost code, contract code, vehicle type
 * name): a legacy repeat, or a row already created through the API with the same key, is not
 * duplicated — the later documents point at the first one (reported). Child rows (locations,
 * maintenances, contract companies, unit fields) are replaced whole, like the API does.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { CouchDoc, PgCrop, resolveCrop, stableId, str } from './lib/couchdb-common.mapping';
import { CampaignIndex } from './lib/couchdb-campaigns.mapping';
import {
  contractActive,
  contractLines,
  entityCategories,
  entityName,
  planCompany,
  planCostExpense,
  planDeposit,
  planLaborService,
  planOriginDestination,
  planSocialEntity,
  planSupply,
  planVehicle,
} from './lib/couchdb-catalogs.mapping';
import { accountsToImport, fetchAll, finish, inTransaction, ofAccount, printMode, Report, Tx } from './lib/couchdb-import';

const prisma = new PrismaClient();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Delegate = { findUnique(a: any): Promise<any>; findFirst(a: any): Promise<any>; upsert(a: any): Promise<any> };

/**
 * Upserts by stable id unless another row of the account already holds the business key: then that
 * row's id is returned untouched (an API-created row, or an earlier legacy repeat).
 */
async function save(
  report: Report,
  entity: string,
  delegate: Delegate,
  id: string,
  create: Record<string, unknown>,
  update: Record<string, unknown>,
  key?: { where: Record<string, unknown>; label: string },
): Promise<string> {
  if (key) {
    const holder = await delegate.findFirst({ where: { ...key.where, NOT: { id } }, select: { id: true } });
    if (holder) {
      report.warn(`${entity}: ${key.label} ya existe (${holder.id}) → se usa ese, no se duplica`);
      report.updated(entity, 0);
      return holder.id;
    }
  }
  const existed = Boolean(await delegate.findUnique({ where: { id }, select: { id: true } }));
  await delegate.upsert({ where: { id }, create: { id, ...create }, update });
  report.saved(entity, existed);
  return id;
}

interface Context {
  countryIds: Map<string, string>;
  inputTypeIds: Map<string, number>;
  couchCrops: Map<string, CouchDoc>;
  pgCrops: PgCrop[];
}

async function importSupply(tx: Tx, report: Report, doc: CouchDoc, accountId: string | null, ctx: Context): Promise<void> {
  const warnings: string[] = [];
  const plan = planSupply(doc, warnings);
  const label = `insumo "${plan.data.name}" (${doc._id})`;
  warnings.forEach((w) => report.warn(`${label}: ${w}`));
  const crop = plan.cropRef ? resolveCrop(plan.cropRef, ctx.couchCrops, ctx.pgCrops) : null;
  if (plan.cropRef && !crop) report.warn(`${label}: cultivo ${plan.cropRef} no está en el catálogo → sin cultivo`);
  const data = {
    ...plan.data,
    inputTypeId: plan.typeCode ? ctx.inputTypeIds.get(plan.typeCode) ?? null : null,
    countryId: plan.countryCode ? ctx.countryIds.get(plan.countryCode) ?? null : null,
    cropId: crop?.id ?? null,
  };
  const id = stableId('input', accountId ?? 'platform', doc._id);
  await save(report, accountId ? 'insumos' : 'insumos de plataforma', tx.input, id, { ...data, accountId }, data);
}

async function main() {
  const dbs = [
    'deposits', 'supplies', 'social-entities', 'categories', 'labors-services', 'vehicles', 'costs-expenses',
    'origins-destinations', 'companies', 'corporate-contract', 'companies-by-contract', 'productive-units',
    'fields-by-product-unit', 'campaigns', 'crops',
  ] as const;
  const all = Object.fromEntries(
    await Promise.all(dbs.map(async (db) => [db, await fetchAll(db, { optional: db !== 'campaigns' })] as const)),
  ) as Record<(typeof dbs)[number], CouchDoc[]>;
  console.log(`CouchDB: ${dbs.map((d) => `${all[d].length} ${d}`).join(', ')}`);
  printMode();

  const ctx: Context = {
    countryIds: new Map((await prisma.country.findMany()).map((c) => [c.code.toUpperCase(), c.id])),
    inputTypeIds: new Map((await prisma.inputType.findMany()).map((t) => [t.code, t.id])),
    couchCrops: new Map(all.crops.map((c) => [c._id, c])),
    pgCrops: await prisma.crop.findMany({ select: { id: true, descriptionES: true, descriptionPT: true, descriptionEN: true } }),
  };
  const pgCategories = await prisma.entityCategory.findMany();
  const couchCategories = new Map(all.categories.map((c) => [c._id, c]));
  const total = new Report();
  let failed = 0;

  // ── Platform supplies ──────────────────────────────────────────────────
  const orphanSupplies = all.supplies.filter((s) => !str(s.accountId));
  if (orphanSupplies.length) {
    await inTransaction(prisma, `Plataforma: ${orphanSupplies.length} insumos sin cuenta`, total, async (tx, report) => {
      for (const doc of orphanSupplies) {
        if (doc.isDefault !== true) report.skipped('insumos de plataforma', `${doc._id}: sin accountId y sin isDefault`);
        else await importSupply(tx, report, doc, null, ctx);
      }
    });
  }

  const accountDocs = [
    'deposits', 'supplies', 'social-entities', 'labors-services', 'vehicles', 'origins-destinations', 'companies',
    'corporate-contract', 'productive-units',
  ] as const;
  const couchIds = accountDocs.flatMap((db) => all[db].map((d) => str(d.accountId)));
  for (const { couchId, pgId: accountId } of await accountsToImport(prisma, couchIds)) {
    const mine = (db: (typeof dbs)[number]) => ofAccount(all[db], couchId).sort((a, b) => a._id.localeCompare(b._id));
    const ok = await inTransaction(prisma, `Cuenta ${couchId}`, total, async (tx, report) => {
      // ── Deposits ─────────────────────────────────────────────────────────
      for (const doc of mine('deposits')) {
        const plan = planDeposit(doc);
        const id = await save(report, 'depósitos', tx.deposit, stableId('deposit', accountId, doc._id), { ...plan.data, accountId }, plan.data);
        await tx.depositLocation.deleteMany({ where: { depositId: id } });
        if (plan.locations.length) await tx.depositLocation.createMany({ data: plan.locations.map((name) => ({ depositId: id, name })) });
      }

      // ── Labor services, origins/destinations ────────────────────────────
      for (const doc of mine('labors-services')) {
        const data = planLaborService(doc);
        await save(report, 'labores/servicios', tx.laborService, stableId('labor-service', accountId, doc._id), { ...data, accountId }, data);
      }
      for (const doc of mine('origins-destinations')) {
        const data = planOriginDestination(doc);
        await save(report, 'orígenes/destinos', tx.originDestination, stableId('origin-destination', accountId, doc._id), { ...data, accountId }, data);
      }

      // ── Costs (global in CouchDB → a copy per account) ──────────────────
      for (const doc of [...all['costs-expenses']].sort((a, b) => a._id.localeCompare(b._id))) {
        const data = planCostExpense(doc);
        if (!data.costCode) {
          report.skipped('costos/gastos', `${doc._id} sin código`);
          continue;
        }
        await save(report, 'costos/gastos', tx.costExpense, stableId('cost-expense', accountId, doc._id), { ...data, accountId }, data, {
          where: { accountId, costCode: data.costCode },
          label: `código ${data.costCode}`,
        });
      }

      // ── Third parties ────────────────────────────────────────────────────
      for (const doc of mine('social-entities')) {
        const plan = planSocialEntity(doc);
        const name = entityName(plan.data);
        const label = `tercero "${name ?? doc._id}"`;
        if (!name) {
          report.skipped('terceros', `${doc._id}: sin nombre ni razón social`);
          continue;
        }
        const cats = entityCategories(doc, couchCategories, pgCategories);
        if (cats.unknown.length) report.warn(`${label}: categorías sin código en entity_categories → se quitan: ${cats.unknown.join(', ')}`);
        const data = { ...plan.data, categories: cats.codes, logoFile: plan.data.logoFile ?? Prisma.JsonNull };
        const keys = [
          ...(data.taxCode ? [{ accountId, taxCode: data.taxCode }] : []),
          ...(data.document ? [{ accountId, document: data.document }] : []),
        ];
        await save(report, 'terceros', tx.socialEntity, stableId('social-entity', accountId, doc._id), { ...data, accountId }, data, keys.length
          ? { where: { OR: keys }, label: `CUIT/documento ${data.taxCode ?? data.document}` }
          : undefined);
      }

      // ── Vehicles and their types ─────────────────────────────────────────
      const typeNames = new Map<string, string>();
      for (const doc of mine('vehicles')) {
        const warnings: string[] = [];
        const plan = planVehicle(doc, warnings);
        const label = `vehículo ${plan.data.patent ?? doc._id}`;
        warnings.forEach((w) => report.warn(`${label}: ${w}`));
        if (plan.data.vehicleType) typeNames.set(plan.data.vehicleType.toLowerCase(), plan.data.vehicleType);
        const data = {
          ...plan.data,
          insurancePolicyFile: plan.data.insurancePolicyFile ?? Prisma.JsonNull,
          photoFile: plan.data.photoFile ?? Prisma.JsonNull,
          documentFile: plan.data.documentFile ?? Prisma.JsonNull,
        };
        const id = await save(report, 'vehículos', tx.vehicle, stableId('vehicle', accountId, doc._id), { ...data, accountId }, data,
          plan.data.patent ? { where: { accountId, patent: plan.data.patent }, label: `patente ${plan.data.patent}` } : undefined);
        if (id !== stableId('vehicle', accountId, doc._id)) continue;
        await tx.vehicleMaintenance.deleteMany({ where: { vehicleId: id } });
        await tx.vehicleSpecification.deleteMany({ where: { vehicleId: id } });
        if (plan.maintenances.length) await tx.vehicleMaintenance.createMany({ data: plan.maintenances.map((m) => ({ ...m, vehicleId: id })) });
        if (plan.specifications.length) await tx.vehicleSpecification.createMany({ data: plan.specifications.map((s) => ({ ...s, vehicleId: id })) });
      }
      for (const name of typeNames.values()) {
        const existing = await tx.vehicleType.findFirst({ where: { accountId, name: { equals: name, mode: 'insensitive' } } });
        if (!existing) await tx.vehicleType.create({ data: { accountId, name } });
        report.saved('tipos de vehículo', Boolean(existing));
      }

      // ── Supplies ─────────────────────────────────────────────────────────
      for (const doc of mine('supplies')) await importSupply(tx, report, doc, accountId, ctx);

      // ── Companies ────────────────────────────────────────────────────────
      const companyIds = new Map<string, string>(); // legacy companyId → companies.id
      for (const doc of mine('companies')) {
        const plan = planCompany(doc);
        const id = stableId('company', accountId, plan.key);
        let tributaryCode = plan.taxCode;
        if (!tributaryCode) {
          tributaryCode = `SIN-CUIT-${id.slice(0, 8)}`;
          report.warn(`sociedad "${plan.data.fantasyName}": sin CUIT ("${str(doc.trybutaryCode)}") → ${tributaryCode} (corregir en la app)`);
        }
        const data = { ...plan.data, tributaryCode };
        const saved = await save(report, 'sociedades', tx.company, id, { ...data, accountId }, data, {
          where: { accountId, tributaryCode },
          label: `CUIT ${tributaryCode}`,
        });
        companyIds.set(plan.key, saved);
        companyIds.set(doc._id, saved);
      }

      // ── Corporate contracts ──────────────────────────────────────────────
      const campaigns = new CampaignIndex(mine('campaigns'));
      for (const doc of mine('corporate-contract')) {
        const code = str(doc.idContract) || str(doc.contractId) || doc._id;
        const label = `contrato societario ${code}`;
        const rows = all['companies-by-contract'].filter((r) => str(r.contractId) === code && companyIds.has(str(r.companyId)));
        const { lines, problem } = contractLines(rows);
        if (problem) report.warn(`${label}: ${problem}`);
        const strays = all['companies-by-contract'].filter((r) => str(r.contractId) === code && !companyIds.has(str(r.companyId)) && str(r.companyId));
        if (strays.length && rows.length === 0) report.warn(`${label}: sus ${strays.length} sociedades no son de la cuenta → sin sociedades`);
        let campaignId: string | null = null;
        if (str(doc.campaignId)) {
          const hit = campaigns.resolve(doc.campaignId);
          const candidate = hit.campaign ? stableId('campaign', accountId, hit.campaign._id) : null;
          campaignId = candidate && (await tx.campaign.findUnique({ where: { id: candidate }, select: { id: true } })) ? candidate : null;
          if (!campaignId) report.warn(`${label}: ${hit.why ?? 'la campaña no está importada'} → sin campaña`);
        }
        const data = { description: str(doc.description) || code, isActive: contractActive(doc.status), campaignId };
        const id = await save(report, 'contratos societarios', tx.corporateContract, stableId('corporate-contract', accountId, doc._id), { ...data, code, accountId }, data, {
          where: { accountId, code },
          label: `código ${code}`,
        });
        if (id !== stableId('corporate-contract', accountId, doc._id)) continue;
        await tx.corporateContractCompany.deleteMany({ where: { contractId: id } });
        if (lines.length) {
          await tx.corporateContractCompany.createMany({
            data: lines.map((l) => ({ contractId: id, companyId: companyIds.get(l.companyKey)!, participationPercentage: l.percentage, activity: l.activity })),
            skipDuplicates: true,
          });
        }
      }

      // ── Productive units ─────────────────────────────────────────────────
      for (const doc of mine('productive-units')) {
        const key = str(doc.idProductiveUnit) || doc._id;
        const data = { name: str(doc.units) || str(doc.name) || 'Unidad sin nombre', description: str(doc.description) || null };
        const id = await save(report, 'unidades productivas', tx.productiveUnit, stableId('productive-unit', accountId, key), { ...data, accountId }, data);
        await tx.productiveUnitField.deleteMany({ where: { productiveUnitId: id } });
        const fieldRefs = [...new Set(all['fields-by-product-unit'].filter((r) => str(r.productiveUnitId) === key).map((r) => str(r.fieldId)).filter(Boolean))];
        for (const ref of fieldRefs) {
          const field = await tx.field.findFirst({
            where: { accountId, OR: [{ legacyUuid: ref }, { legacyId: ref }, { legacyId: `campos_${ref}` }] },
            select: { id: true },
          });
          if (!field) report.warn(`unidad "${data.name}": campo ${ref} no está importado → se omite`);
          else await tx.productiveUnitField.create({ data: { productiveUnitId: id, fieldId: field.id } });
        }
      }
    });
    if (!ok) failed++;
  }
  finish(total, failed);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
