/**
 * Creates a migration from the changes in schema.prisma (KAN-80).
 *
 *   npm run db:new-migration -- kan80_short_description
 *
 * - The local database (DATABASE_URL) must have every migration applied: it is the "before".
 * - The folder gets a timestamp later than every existing migration (they run in name order).
 * - Statements Prisma always proposes but must not run (hand-written objects such as the
 *   `stocks_identity_key` index) are removed; see lib/migration-tools.ts.
 * - It only writes the file. Review it, then `npx prisma migrate deploy` and
 *   `npm run prisma:generate`.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  MIGRATIONS_DIR,
  MIGRATION_NAME,
  localMigrations,
  nextTimestamp,
  pendingSchemaSql,
  prisma,
  requireDatabaseUrl,
} from './lib/migration-tools';

const description = process.argv[2];
if (!description || !/^[a-z0-9]+(_[a-z0-9]+)*$/.test(description)) {
  console.error('Uso: npm run db:new-migration -- <descripcion_en_snake_case> (ej. kan80_drop_old_column)');
  process.exit(2);
}

const url = requireDatabaseUrl();

try {
  prisma(['migrate', 'status']);
} catch {
  console.error('\nLa base local no tiene todas las migraciones aplicadas: corré `npx prisma migrate deploy` primero.');
  process.exit(1);
}

const sql = pendingSchemaSql(url);
if (!sql) {
  console.log('schema.prisma no tiene cambios respecto de la base: no hay migración que crear.');
  process.exit(0);
}

const name = `${nextTimestamp(localMigrations())}_${description}`;
if (!MIGRATION_NAME.test(name)) throw new Error(`Nombre de migración inválido: ${name}`);

const dir = join(MIGRATIONS_DIR, name);
mkdirSync(dir);
const header = `-- ${description}: <qué cambia y por qué, en una o dos líneas>\n\n`;
writeFileSync(join(dir, 'migration.sql'), `${header}${sql}\n`);

console.log(`Creada prisma/migrations/${name}/migration.sql:\n\n${sql}\n`);
console.log('Revisala (y completá el comentario del principio), después:');
console.log('  npx prisma migrate deploy && npm run prisma:generate');
