/**
 * One-off import of accounts, licences and users from CouchDB into PostgreSQL. Run it FIRST: every
 * other importer needs the account (same id as the CouchDB `accountId`).
 *
 *   licences            → licence_types (platform catalog, its own transaction)
 *   accounts            → accounts (id = CouchDB accountId)
 *   licences-use        → licences (one per account: dates, status, seats)
 *   licence-users,
 *   licence-admin-users → users (by cognitoId, then email; NOTHING is created or changed in Cognito)
 *
 * Usage (from fieldpartner-back/):
 *   COUCHDB_URL=https://user:pass@host/ npm run import:couch-accounts [-- --apply] [-- --account=<id>]
 *   COUCHDB_DB_SUFFIX=_stg for the staging databases. Conventions in scripts/lib/couchdb-import.ts.
 *
 * Decisions (docs/migracion-de-datos.md):
 * - Menu permissions (`modules-users`) start from zero (CLAUDE.md § Auth, KAN-57). Like the API does
 *   with the first ADMIN of a new account, ADMIN and GENERAL_ADMIN users that have no menus get all
 *   of them; USERs get none until their ADMIN assigns them.
 * - Legacy "Inactive" users (email not confirmed) come in PENDING; the first login activates them.
 * - Licence seats of A097 (`licences-use` docs with `assignedAdminId`) are not modeled yet: reported.
 * - Account counters (countFields, countHectares…) are not copied: the legacy ones were never updated.
 */
import { PrismaClient, UserRole, UserState } from '@prisma/client';
import { CouchDoc, norm, stableId, str } from './lib/couchdb-common.mapping';
import {
  accountUsage,
  CountryInfo,
  licenceLabel,
  pickUsers,
  planAccount,
  planLicence,
  planLicenceType,
  planUser,
  userCandidate,
} from './lib/couchdb-accounts.mapping';
import { finish, fetchAll, inTransaction, INTO_ACCOUNT, ONLY_ACCOUNT, printMode, Report, Tx } from './lib/couchdb-import';

const prisma = new PrismaClient();

async function importLicenceTypes(tx: Tx, catalog: CouchDoc[], report: Report): Promise<Map<string, string>> {
  const ids = new Map<string, string>(); // legacy licences.id → licence_types.id
  const systems = await tx.system.findMany({ select: { id: true, name: true, code: true, version: true } });
  const systemOf = (label: string | null) => {
    if (!label) return null;
    const n = norm(label);
    return systems.find((s) => norm(s.name) === n || norm(s.code) === n || norm(`${s.name}: ${s.version ?? ''}`) === n)?.id ?? null;
  };
  for (const doc of catalog) {
    const plan = planLicenceType(doc);
    if ('skip' in plan) {
      report.skipped('tipos de licencia', plan.skip);
      continue;
    }
    const id = stableId('licence-type', plan.legacyId);
    const systemId = systemOf(plan.systemLabel);
    if (plan.systemLabel && !systemId) report.warn(`licencia ${plan.legacyId}: sistema "${plan.systemLabel}" no existe → sin sistema`);
    const existed = Boolean(await tx.licenceType.findUnique({ where: { id }, select: { id: true } }));
    await tx.licenceType.upsert({ where: { id }, create: { id, ...plan.data, systemId }, update: { ...plan.data, systemId } });
    report.saved('tipos de licencia', existed);
    ids.set(plan.legacyId, id);
  }
  return ids;
}

async function main() {
  const [catalog, accounts, usages, licenceUsers, adminUsers] = await Promise.all([
    fetchAll('licences', { optional: true }),
    fetchAll('accounts'),
    fetchAll('licences-use', { optional: true }),
    fetchAll('licence-users'),
    fetchAll('licence-admin-users', { optional: true }),
  ]);
  console.log(
    `CouchDB: ${catalog.length} licencias, ${accounts.length} cuentas, ${usages.length} usos de licencia, ` +
      `${licenceUsers.length} licence-users, ${adminUsers.length} licence-admin-users`,
  );
  printMode();
  if (INTO_ACCOUNT && !ONLY_ACCOUNT) throw new Error('--into needs --account');

  const countries = new Map<string, CountryInfo>();
  for (const c of await prisma.country.findMany()) countries.set(c.code.toUpperCase(), c);
  const menuIds = (await prisma.menuModule.findMany({ select: { id: true } })).map((m) => m.id);
  if (!menuIds.length) console.log('⚠ menu_modules está vacía: los ADMIN quedan sin menús (correr import:couch-menus antes)\n');

  const total = new Report();
  let failed = 0;
  const licenceTypeIds = new Map<string, string>();
  await inTransaction(prisma, 'Plataforma: tipos de licencia', total, async (tx, report) => {
    for (const [k, v] of await importLicenceTypes(tx, catalog, report)) licenceTypeIds.set(k, v);
  });
  const fallbackTypes = await prisma.licenceType.findMany({ select: { id: true, label: true }, orderBy: { createdAt: 'asc' } });

  // Users are decided globally: a cognitoId / email can only live in one account.
  const { chosen, dropped } = pickUsers([
    ...licenceUsers.map((d) => userCandidate(d, 'licence-users')),
    ...adminUsers.map((d) => userCandidate(d, 'licence-admin-users')),
  ]);

  const today = new Date(new Date().toISOString().slice(0, 10));
  const docs = accounts
    .filter((a) => !ONLY_ACCOUNT || str(a.accountId) === ONLY_ACCOUNT)
    .sort((a, b) => str(a.accountId).localeCompare(str(b.accountId)));
  const seen = new Set<string>();
  for (const doc of docs) {
    const couchId = str(doc.accountId);
    const header = `Cuenta ${couchId || doc._id}${INTO_ACCOUNT ? ` → ${INTO_ACCOUNT}` : ''} "${str(doc.denomination)}"`;
    if (seen.has(couchId)) {
      console.log(`${header}\n  ⚠ accountId repetido en otro documento (${doc._id}) → se omite\n`);
      continue;
    }
    seen.add(couchId);
    const ok = await inTransaction(prisma, header, total, async (tx, report) => {
      const plan = planAccount(doc, countries);
      if ('skip' in plan) return report.skipped('cuentas', plan.skip);
      const accountId = INTO_ACCOUNT ?? plan.id;
      plan.warnings.forEach((w) => report.warn(w));
      const existed = Boolean(await tx.account.findUnique({ where: { id: accountId }, select: { id: true } }));
      // On re-runs the status is kept: it may have been changed in the backoffice after the import.
      await tx.account.upsert({
        where: { id: accountId },
        create: { id: accountId, ...plan.data },
        update: { ...plan.data, status: undefined },
      });
      report.saved('cuentas', existed);

      // ── Users of this account ──────────────────────────────────────────
      const country = countries.get(plan.data.countryCode);
      const users = chosen.filter((c) => c.accountId === couchId).map((c) => planUser(c, country, plan.data.currency));
      for (const d of dropped.filter((x) => x.candidate.accountId === couchId)) {
        report.skipped('usuarios', `${d.candidate.email || d.candidate.doc._id} (${d.candidate.source}): ${d.why}`);
      }
      const activeUsers = users.filter((u) => u.data.state === UserState.ACTIVE).length;

      // ── Licence ────────────────────────────────────────────────────────
      const usage = accountUsage(usages, couchId);
      const catalogDoc = catalog.find((c) => str(c.id) === str(doc.licence) || c._id === str(doc.licence));
      const licence = planLicence(doc, usage, catalogDoc, activeUsers, today);
      licence.warnings.forEach((w) => report.warn(w));
      // Upserted again here (idempotent): in a dry run the platform transaction was rolled back.
      let licenceTypeId = catalogDoc ? (await importLicenceTypes(tx, [catalogDoc], new Report())).get(str(catalogDoc.id) || catalogDoc._id) ?? null : null;
      if (!licenceTypeId) {
        const label = licenceLabel(doc.licenceType) ?? 'L';
        licenceTypeId = fallbackTypes.find((t) => t.label === label)?.id ?? fallbackTypes[0]?.id ?? null;
        report.warn(`licencia "${str(doc.licence)}" no está en el catálogo → tipo ${label} genérico`);
      }
      if (!licenceTypeId) throw new Error('no hay tipos de licencia en PostgreSQL (correr prisma/seed.sql)');
      const seats = usages.filter((u) => str(u.accountId) === couchId && u !== usage).length;
      if (seats) report.warn(`${seats} lugares de licencia (A097, licences-use) no se migran: el esquema nuevo no los modela`);
      const licenceId = stableId('licence', accountId);
      const licenceData = {
        licenceTypeId,
        startDate: licence.startDate,
        endDate: licence.endDate,
        status: licence.status,
        activeUsersAllowed: licence.activeUsersAllowed,
        amountLicencesAllowed: licence.amountLicencesAllowed,
        countryCode: licence.countryCode,
      };
      const licenceExisted = Boolean(await tx.licence.findUnique({ where: { id: licenceId }, select: { id: true } }));
      await tx.licence.upsert({ where: { id: licenceId }, create: { id: licenceId, accountId, ...licenceData }, update: licenceData });
      report.saved('licencias', licenceExisted);
      await tx.account.update({ where: { id: accountId }, data: { countLicences: 1 } });

      // ── Users ──────────────────────────────────────────────────────────
      for (const u of users) {
        u.warnings.forEach((w) => report.warn(`usuario ${u.data.email}: ${w}`));
        const existing =
          (await tx.user.findUnique({ where: { cognitoId: u.cognitoId }, select: { id: true, licence: { select: { accountId: true } } } })) ??
          (await tx.user.findUnique({ where: { email: u.data.email }, select: { id: true, licence: { select: { accountId: true } } } }));
        if (existing && existing.licence.accountId !== accountId) {
          report.skipped('usuarios', `${u.data.email}: ya existe en PostgreSQL en la cuenta ${existing.licence.accountId}`);
          continue;
        }
        let userId: string;
        if (existing) {
          // Re-run: identity and profile follow CouchDB; state and role may have been changed in the app.
          await tx.user.update({
            where: { id: existing.id },
            data: { cognitoId: u.cognitoId, email: u.data.email, username: u.data.username, language: u.data.language, photoName: u.data.photoName },
          });
          userId = existing.id;
        } else {
          userId = stableId('user', u.cognitoId);
          await tx.user.create({ data: { id: userId, licenceId, cognitoId: u.cognitoId, ...u.data } });
        }
        report.saved('usuarios', Boolean(existing));
        if (u.data.role !== UserRole.USER && menuIds.length && !(await tx.userMenuPermission.count({ where: { userId } }))) {
          await tx.userMenuPermission.createMany({ data: menuIds.map((menuModuleId) => ({ userId, menuModuleId })), skipDuplicates: true });
          report.info(`usuario ${u.data.email} (${u.data.role}): todos los menús (${menuIds.length})`);
        }
      }
      const admins = users.filter((u) => u.data.role !== UserRole.USER).length;
      if (users.length && !admins) report.warn('la cuenta no tiene ningún ADMIN: nadie puede dar de alta usuarios ni asignar menús');
      report.info(`${users.length} usuarios (${admins} admin, ${activeUsers} activos), licencia ${licence.status} hasta ${licence.endDate.toISOString().slice(0, 10)}`);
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
