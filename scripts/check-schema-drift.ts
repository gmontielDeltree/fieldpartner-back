/**
 * Fails when the database at DATABASE_URL does not match schema.prisma (KAN-80).
 *
 *   npm run db:check-drift
 *
 * In CI the database is built only from prisma/migrations, so a failure means a schema change
 * without its migration (or a migration that does something the schema does not say).
 * Hand-written objects that Prisma cannot express are ignored (lib/migration-tools.ts).
 */
import 'dotenv/config';
import { pendingSchemaSql, requireDatabaseUrl } from './lib/migration-tools';

const sql = pendingSchemaSql(requireDatabaseUrl());
if (sql) {
  console.error('La base no coincide con schema.prisma. Falta una migración con este SQL');
  console.error('(o una migración hace algo que el schema no dice):\n');
  console.error(sql);
  console.error('\nCreala con: npm run db:new-migration -- <descripcion>');
  process.exit(1);
}
console.log('OK: las migraciones reproducen schema.prisma.');
