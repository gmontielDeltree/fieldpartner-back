/**
 * One-off import of zones and campaigns (with their zafras) from CouchDB into PostgreSQL.
 * Order: after import:couch-accounts and import:couch-fields (it links each campaign with the lot
 * layout of its branch), before import:couch-catalogs and import:couch-activities.
 *
 *   zones     → zones
 *   campaigns → campaigns; lotLayoutId = layout with legacyBranchId = campaign.lotBranchId ?? 'legacy'
 *               (created empty, named like the fields import does, when the fields import has not
 *               run or the branch has no lots); a CLOSED campaign freezes its layout (lockedAt),
 *               the same as CampaignBusiness.lockLayoutIfClosed.
 *
 * Usage: COUCHDB_URL=… npm run import:couch-campaigns [-- --apply] [-- --account=<id> [--into=<id>]]
 * Conventions (dry run, one transaction per account, idempotent): scripts/lib/couchdb-import.ts.
 * `zoneId` of a campaign is free text: it is matched with a zone by `_id` or name, else left empty.
 */
import { CampaignState, PrismaClient } from '@prisma/client';
import { dayOf, stableId, str } from './lib/couchdb-common.mapping';
import { planCampaign, resolveZone } from './lib/couchdb-campaigns.mapping';
import { planLayouts } from './lib/couchdb-fields.mapping';
import { accountsToImport, fetchAll, finish, inTransaction, ofAccount, printMode, Report } from './lib/couchdb-import';

const prisma = new PrismaClient();

async function main() {
  const [campaigns, zones] = await Promise.all([fetchAll('campaigns'), fetchAll('zones', { optional: true })]);
  console.log(`CouchDB: ${campaigns.length} campañas, ${zones.length} zonas`);
  printMode();
  const total = new Report();
  let failed = 0;

  for (const { couchId, pgId: accountId } of await accountsToImport(prisma, [...campaigns, ...zones].map((d) => str(d.accountId)))) {
    const accountCampaigns = ofAccount(campaigns, couchId).sort((a, b) => a._id.localeCompare(b._id));
    const accountZones = ofAccount(zones, couchId);
    const ok = await inTransaction(prisma, `Cuenta ${couchId}: ${accountCampaigns.length} campañas, ${accountZones.length} zonas`, total, async (tx, report) => {
      const countries = new Map((await tx.country.findMany({ select: { id: true, code: true } })).map((c) => [c.code, c.id]));
      const account = await tx.account.findUniqueOrThrow({ where: { id: accountId }, select: { countryCode: true } });

      for (const z of accountZones) {
        const id = stableId('zone', accountId, z._id);
        const data = { name: str(z.zone) || str(z.name) || 'Zona sin nombre', description: str(z.description) || null, countryId: countries.get(account.countryCode) ?? null };
        const existed = Boolean(await tx.zone.findUnique({ where: { id }, select: { id: true } }));
        await tx.zone.upsert({ where: { id }, create: { id, accountId, ...data }, update: data });
        report.saved('zonas', existed);
      }

      const names = new Set<string>();
      for (const doc of accountCampaigns) {
        const plan = planCampaign(doc, dayOf);
        const label = `campaña "${plan.data.name}" (${doc._id})`;
        plan.warnings.forEach((w) => report.warn(`${label}: ${w}`));
        if (names.has(plan.data.name.toLowerCase())) report.warn(`${label}: nombre repetido en la cuenta (las referencias por nombre no se pueden resolver)`);
        names.add(plan.data.name.toLowerCase());

        let layout = await tx.lotLayout.findUnique({
          where: { accountId_legacyBranchId: { accountId, legacyBranchId: plan.branchId } },
          select: { id: true },
        });
        if (!layout) {
          const [named] = planLayouts([plan.branchId], accountCampaigns).filter((l) => l.legacyBranchId === plan.branchId);
          layout = await tx.lotLayout.create({
            data: { accountId, legacyBranchId: plan.branchId, name: named?.name ?? plan.data.name, promotedAt: named?.promotedAt ?? null },
            select: { id: true },
          });
          report.warn(`${label}: el layout ${plan.branchId} no existía (¿falta import:couch-fields?) → se crea vacío`);
        }

        const zone = resolveZone(plan.zoneRef, accountZones);
        if (plan.zoneRef && !zone) report.warn(`${label}: zona "${plan.zoneRef}" no existe → sin zona`);
        const id = stableId('campaign', accountId, doc._id);
        const data = { ...plan.data, lotLayoutId: layout.id, zoneId: zone ? stableId('zone', accountId, zone._id) : null };
        const existed = Boolean(await tx.campaign.findUnique({ where: { id }, select: { id: true } }));
        await tx.campaign.upsert({ where: { id }, create: { id, accountId, ...data }, update: data });
        report.saved('campañas', existed);
        if (plan.data.state === CampaignState.CLOSED) {
          await tx.lotLayout.updateMany({ where: { id: layout.id, lockedAt: null }, data: { lockedAt: new Date() } });
        }
        report.info(`${existed ? 'update' : 'create'} ${label} ${plan.data.state} zafras [${plan.data.zafras.join(', ')}] layout ${plan.branchId}`);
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
