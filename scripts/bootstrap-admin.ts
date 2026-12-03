/**
 * Creates the first GENERAL_ADMIN of an empty local database (KAN-80).
 *
 * On a fresh database there is no GENERAL_ADMIN, and accounts are only created from the
 * backoffice by one (there is no public sign-up), so somebody has to be the first. This script
 * does what `AccountBusiness.executeCreate` does for a Cat A account (account, licence, company,
 * corporate contract "1", user with every menu) but the user is GENERAL_ADMIN, and the Cognito
 * user may already exist (the user pool is shared by every developer).
 *
 * Usage (from fieldpartner-back/, after `npx prisma migrate deploy` and `prisma/seed.sql`):
 *   npm run db:bootstrap-admin -- --email=you@example.com --password='Temp#2026x'
 *   ...shows the plan (dry run); add --apply to write.
 *
 * Options:
 *   --email=        required; the Cognito username.
 *   --password=     temporary password, only when the email is NOT in Cognito yet (the user is
 *                   created and the first login asks for a new one). Ignored otherwise.
 *   --name=         user name (default: the part of the email before @).
 *   --account=      account / company name (default "Cuenta de desarrollo").
 *   --country=      country code from `countries` (default AR).
 *   --tax-code=     company CUIT (default 20000000001).
 *   --cognito-sub=  skip Cognito and use this sub (when you already know it).
 *   --allow-remote  allow a DATABASE_URL that is not localhost (never production).
 *
 * Scripts sit outside the module structure: they talk to Prisma and Cognito directly on purpose.
 */
import 'dotenv/config';
import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  AccountCategory,
  AccountStatus,
  CurrencyCode,
  LicenceStatus,
  PrismaClient,
  UserRole,
  UserState,
} from '@prisma/client';

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    return [key, rest.length ? rest.join('=') : 'true'] as const;
  }),
);
const APPLY = args.get('apply') === 'true';
const email = (args.get('email') ?? '').trim().toLowerCase();
const password = args.get('password');
const username = args.get('name') ?? email.split('@')[0];
const denomination = args.get('account') ?? 'Cuenta de desarrollo';
const countryCode = (args.get('country') ?? 'AR').toUpperCase();
const tributaryCode = args.get('tax-code') ?? '20000000001';
const knownSub = args.get('cognito-sub');

const fail = (message: string): never => {
  console.error(`\n✗ ${message}`);
  process.exit(1);
};

/** Never against production, and only against a local database unless asked. */
const assertSafeTarget = () => {
  if (process.env.NODE_ENV === 'production') fail('NODE_ENV=production: este script es solo para bases de desarrollo.');
  const url = process.env.DATABASE_URL ?? fail('DATABASE_URL no está definida (copiá .env.example a .env).');
  const host = new URL(url).hostname;
  const local = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host);
  if (!local && args.get('allow-remote') !== 'true') {
    fail(`DATABASE_URL apunta a ${host}, no a una base local. Si es a propósito (y no es producción), --allow-remote.`);
  }
};

const cognitoClient = () =>
  new CognitoIdentityProviderClient({
    region: process.env.AWS_REGION ?? fail('Falta AWS_REGION en .env.'),
    credentials: {
      accessKeyId: process.env.AWS_ACCESSKEYID ?? fail('Falta AWS_ACCESSKEYID en .env.'),
      secretAccessKey: process.env.AWS_SECRETACCESSKEY ?? fail('Falta AWS_SECRETACCESSKEY en .env.'),
    },
  });

const userPoolId = () => process.env.AWS_COGNITO_USER_POOL_ID ?? fail('Falta AWS_COGNITO_USER_POOL_ID en .env.');

/** The Cognito sub of the email, or null when the user does not exist in the pool. */
const findCognitoUser = async (client: CognitoIdentityProviderClient) => {
  try {
    const user = await client.send(new AdminGetUserCommand({ UserPoolId: userPoolId(), Username: email }));
    const sub = user.UserAttributes?.find((attribute) => attribute.Name === 'sub')?.Value;
    return sub ? { sub, status: user.UserStatus ?? '?' } : null;
  } catch (error) {
    if (error instanceof UserNotFoundException) return null;
    throw error;
  }
};

/** Same as CognitoService.registerAdminUser: temporary password, no email from Cognito. */
const createCognitoUser = async (client: CognitoIdentityProviderClient): Promise<string> => {
  const created = await client.send(
    new AdminCreateUserCommand({
      UserPoolId: userPoolId(),
      Username: email,
      TemporaryPassword: password,
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        { Name: 'email', Value: email },
        { Name: 'email_verified', Value: 'true' },
        { Name: 'name', Value: username },
      ],
    }),
  );
  return created.User?.Attributes?.find((attribute) => attribute.Name === 'sub')?.Value ?? fail('Cognito no devolvió el sub del usuario.');
};

async function main() {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('Falta --email=<email válido>.');
  assertSafeTarget();

  const prisma = new PrismaClient();
  try {
    // ── Preconditions in the database ──────────────────────────────────────────────────────
    const country = await prisma.country.findUnique({ where: { code: countryCode } });
    if (!country) fail(`No existe el país ${countryCode} en countries: ¿corriste prisma/seed.sql?`);
    const licenceType =
      (await prisma.licenceType.findFirst({ where: { label: 'L' } })) ?? (await prisma.licenceType.findFirst());
    if (!licenceType) fail('No hay tipos de licencia: ¿corriste prisma/seed.sql?');
    if (await prisma.user.findUnique({ where: { email } })) {
      fail(`${email} ya existe en esta base. Para hacerlo GENERAL_ADMIN: UPDATE users SET role = 'GENERAL_ADMIN' WHERE email = '${email}';`);
    }
    const menus = await prisma.menuModule.findMany({ select: { id: true } });

    // ── Cognito ────────────────────────────────────────────────────────────────────────────
    let cognitoSub = knownSub ?? null;
    let createInCognito = false;
    if (!cognitoSub) {
      const existing = await findCognitoUser(cognitoClient());
      if (existing) {
        cognitoSub = existing.sub;
        console.log(`Cognito: ${email} ya existe (estado ${existing.status}); se usa su sub y su contraseña actual.`);
      } else {
        if (!password) fail(`${email} no existe en Cognito: pasá --password=<contraseña temporal> para crearlo.`);
        createInCognito = true;
        console.log(`Cognito: ${email} no existe; se crea con la contraseña temporal (el primer login pide una nueva).`);
      }
    }
    if (cognitoSub && (await prisma.user.findUnique({ where: { cognitoId: cognitoSub } }))) {
      fail('Ese usuario de Cognito ya está asociado a otro usuario de esta base.');
    }

    console.log(`\nPlan (${APPLY ? 'se escribe' : 'dry run: agregá --apply para escribir'}):`);
    console.log(`  cuenta Cat A "${denomination}" (${countryCode}, ${country.currency}), ACTIVE`);
    console.log(`  licencia ${licenceType.label} ACTIVE por 10 años, 10 usuarios`);
    console.log(`  sociedad "${denomination}" CUIT ${tributaryCode} + contrato societario "1" al 100 %`);
    console.log(`  usuario ${email} (${username}) GENERAL_ADMIN, PENDING hasta el primer login, ${menus.length} menús`);
    if (!menus.length) {
      console.log('\n  ⚠ menu_modules está vacía: el front no va a mostrar menús. Se cargan con');
      console.log('    `npm run import:couch-menus -- --apply` (COUCHDB_URL) o desde un dump de otra base.');
    }
    if (!APPLY) return;

    // ── Write ──────────────────────────────────────────────────────────────────────────────
    let createdSub: string | null = null;
    if (createInCognito) {
      createdSub = await createCognitoUser(cognitoClient());
      cognitoSub = createdSub;
    }

    try {
      const currency = country.currency as CurrencyCode;
      const account = await prisma.$transaction(async (tx) => {
        const created = await tx.account.create({
          data: {
            category: AccountCategory.A,
            denomination,
            countryCode,
            currency,
            status: AccountStatus.ACTIVE,
            countLicences: 1,
          },
        });
        const start = new Date();
        const end = new Date(start);
        end.setFullYear(end.getFullYear() + 10);
        const licence = await tx.licence.create({
          data: {
            accountId: created.id,
            licenceTypeId: licenceType.id,
            startDate: start,
            endDate: end,
            activeUsersAllowed: 10,
            amountLicencesAllowed: 1,
            countryCode,
            status: LicenceStatus.ACTIVE,
          },
        });
        const company = await tx.company.create({
          data: { accountId: created.id, fantasyName: denomination, socialReason: denomination, tributaryCode, countryCode },
        });
        await tx.corporateContract.create({
          data: {
            accountId: created.id,
            code: '1',
            description: denomination,
            isActive: true,
            companies: { create: { companyId: company.id, participationPercentage: 100 } },
          },
        });
        await tx.user.create({
          data: {
            licenceId: licence.id,
            cognitoId: cognitoSub,
            email,
            username,
            language: country.language || 'es',
            role: UserRole.GENERAL_ADMIN,
            isAdmin: true,
            currency,
            photoName: '',
            state: UserState.PENDING,
            menuPermissions: { createMany: { data: menus.map((menu) => ({ menuModuleId: menu.id })) } },
          },
        });
        return created;
      });

      console.log(`\n✓ Listo. Cuenta ${account.id}`);
      console.log('  (ese id va en la línea (1) de prisma/test-data.sql si querés datos de prueba)');
      console.log(`  Entrá al front o al backoffice con ${email}${createInCognito ? ' y la contraseña temporal: te pide una nueva' : ''}.`);
    } catch (error) {
      // The DB failed after Cognito created the user: undo it, as AccountBusiness does.
      if (createdSub) {
        await cognitoClient()
          .send(new AdminDeleteUserCommand({ UserPoolId: userPoolId(), Username: email }))
          .catch((cleanupError) => console.error('No se pudo borrar el usuario recién creado en Cognito:', cleanupError));
      }
      throw error;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
