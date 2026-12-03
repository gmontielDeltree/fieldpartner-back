/**
 * Checks the migrations a branch adds against its base (KAN-80):
 *
 *   npm run db:check-migrations -- origin/main
 *
 * - Migrations already on the base are never edited, renamed or deleted: other databases
 *   already ran them, and Prisma would ask those developers to reset theirs.
 * - New migration folders are named `<14 digits>_<snake_case>` and sort after the latest one
 *   on the base. Migrations run in name order, so an older timestamp would run before tables
 *   it may depend on. If main moved on, rename the folder (`npm run db:new-migration` picks
 *   the right timestamp).
 */
import { execFileSync } from 'child_process';
import { MIGRATION_NAME } from './lib/migration-tools';

const base = process.argv[2];
if (!base) {
  console.error('Uso: npm run db:check-migrations -- <rama base> (ej. origin/main)');
  process.exit(2);
}

const git = (args: string[]): string[] =>
  execFileSync('git', args, { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const PREFIX = 'prisma/migrations/';
const baseNames = git(['ls-tree', '--name-only', `${base}:prisma/migrations`]).filter((name) =>
  MIGRATION_NAME.test(name),
);
const latestBase = baseNames.sort().pop() ?? '';

const errors: string[] = [];
const added = new Set<string>();

for (const line of git(['diff', '--name-status', `${base}...HEAD`, '--', PREFIX])) {
  const [status, ...paths] = line.split('\t');
  if (status === 'A') {
    const folder = paths[0].slice(PREFIX.length).split('/')[0];
    added.add(folder);
    continue;
  }
  errors.push(`${paths.join(' → ')}: una migración que ya está en ${base} no se modifica (${status}). Hacé una nueva.`);
}

for (const folder of [...added].sort()) {
  if (!MIGRATION_NAME.test(folder)) {
    errors.push(`${folder}: el nombre tiene que ser <14 dígitos>_<descripcion_en_snake_case>.`);
  } else if (folder <= latestBase) {
    errors.push(
      `${folder}: queda antes de la última migración de ${base} (${latestBase}). Renombrá la carpeta con un timestamp posterior.`,
    );
  }
}

if (errors.length) {
  console.error(errors.map((error) => `- ${error}`).join('\n'));
  process.exit(1);
}
console.log(`OK: ${added.size} migración(es) nueva(s), ninguna modificada; última en ${base}: ${latestBase}.`);
