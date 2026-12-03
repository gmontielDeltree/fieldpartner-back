# Cómo trabajar en fieldpartner-back

Guía para quien clona el repo y trabaja con su propia base local. Las reglas de código
(estructura de módulos, seguridad, Prisma, PostGIS) están en [`CLAUDE.md`](CLAUDE.md); las
IAs que no lo leen solas entran por [`AGENTS.md`](AGENTS.md).

## 1. Levantar el entorno

Requisitos: Node 22 (el de CI), Docker y Git.

```bash
git clone https://github.com/gmontielDeltree/fieldpartner-back.git
cd fieldpartner-back
npm install

cp .env.example .env          # pedí al equipo los valores de Cognito (AWS_*): no están en el repo
docker compose up -d          # Postgres 16 + PostGIS, base fieldpartner_db en el puerto 5432

npx prisma migrate deploy     # crea todas las tablas desde prisma/migrations
npm run prisma:generate       # cliente de Prisma (y ERD.md)

# datos de referencia (países, cultivos, tipos de insumo, menús…); idempotente
docker exec -i fieldpartner_postgres psql -U postgres -d fieldpartner_db -v ON_ERROR_STOP=1 < prisma/seed.sql

npm run start:dev             # http://localhost:4001
```

- **Usá el `docker-compose.yml` de este repo.** Trae PostGIS, que las migraciones necesitan
  (campos, lotes y recorridas). Un Postgres sin PostGIS falla en la migración `kan65_fields_lots_postgis`.
- Si tenés `psql` instalado, el seed también corre con
  `psql -h localhost -U postgres -d fieldpartner_db -v ON_ERROR_STOP=1 -f prisma/seed.sql`.
- Datos de prueba para el front: `prisma/test-data.sql` (poné el id de tu cuenta en la línea
  marcada con (1)). Nunca en producción.
- **Primer usuario.** El login es contra Cognito (el user pool es compartido), pero la cuenta y el
  usuario tienen que existir también en **tu** base, con el mismo `cognitoId`. No hay registro
  público: las cuentas las crea un `GENERAL_ADMIN` desde el backoffice. En una base vacía
  todavía no hay ninguno, así que pedile a alguien del equipo un dump de su base local
  (`pg_dump -Fc`) y restauralo, o que te cargue tu cuenta y tu usuario. El final de `seed.sql`
  promueve a `GENERAL_ADMIN` un email fijo: si necesitás serlo, corré ese `UPDATE` con el tuyo.
- Para probar endpoints: la colección de [Bruno](https://www.usebruno.com/) está en `bruno/`
  (entorno `local`).

## 2. Flujo de trabajo

- Todo trabajo sale de una tarjeta del tablero Jira **KAN**. Si no existe, se crea (antes
  buscá que no esté).
- Una rama por tarjeta desde `main` actualizado: `feat/kan-<n>-<tema>`, `fix/kan-<n>-…` o
  `chore/kan-<n>-…`. Commits con el número de la tarjeta (`feat(kan-80): …`).
- Antes de cambiar `schema.prisma` o crear una migración, avisá al resto: dos ramas con
  migraciones a la vez se pisan (ver § 3).
- PR a `main` con revisión de otra persona. CI tiene que estar en verde. Si `main` avanzó,
  actualizá tu rama (`git merge origin/main` o rebase) antes de mergear.

### Antes de abrir el PR

```bash
npm run build
npm test
npm run lint                  # corrige lo que puede; tiene que quedar con 0 warnings
npm run db:check-drift        # tu base == schema.prisma (si tocaste el schema)
npm run db:check-migrations -- origin/main
```

Revisá además el checklist de seguridad del `CLAUDE.md` § 2 en cada endpoint nuevo o
modificado: `@Roles`, scoping por cuenta, DTOs de respuesta con `_SELECT`, referencias
validadas contra la cuenta y su `*.spec.ts`.

## 3. Migraciones

`schema.prisma` es la fuente de verdad y `prisma/migrations/` es su historia: cualquiera que
clone el repo y corra `npx prisma migrate deploy` tiene que llegar exactamente al mismo modelo.
CI lo comprueba en cada PR (crea una base vacía, corre todas las migraciones y compara con el
schema).

### Crear una migración

```bash
npx prisma migrate deploy                    # tu base al día con main
# … editar prisma/schema.prisma …
npm run db:new-migration -- kan80_descripcion_corta
# revisar prisma/migrations/<timestamp>_kan80_descripcion_corta/migration.sql
npx prisma migrate deploy
npm run prisma:generate
```

`db:new-migration` arma el SQL con `prisma migrate diff` contra tu base y además:

- le pone a la carpeta un timestamp **posterior a la última migración** que exista (las
  migraciones corren en orden de nombre);
- saca las sentencias que Prisma propone siempre pero que **no** van: hoy, el
  `DROP INDEX "stocks_identity_key"` (índice único con `NULLS NOT DISTINCT` escrito a mano en
  KAN-71). La lista está en `scripts/lib/migration-tools.ts`.

**No uses `prisma migrate dev`**: generaría y aplicaría ese `DROP INDEX`, y en cada corrida
propondría de nuevo borrar los objetos que Prisma no expresa (el índice de stock, los `CHECK` de
geometría y el índice parcial de nombres de lote de PostGIS).

### Reglas

1. **Nunca se edita, renombra ni borra una migración que ya está en `main`.** Otras bases ya
   la corrieron y Prisma les pediría resetear la suya. Si algo salió mal, se corrige con una
   migración nueva.
2. **Las migraciones nuevas van al final.** Si `main` sumó migraciones mientras trabajabas y la
   tuya quedó con un timestamp anterior, CI falla: borrá tu carpeta, actualizá la rama,
   `npx prisma migrate deploy` y volvé a correr `db:new-migration` (o renombrá la carpeta si el
   SQL sigue siendo válido).
3. **Si dos ramas tocan el mismo modelo**, la segunda en mergear regenera su migración sobre el
   schema de `main`.
4. Objetos que Prisma no puede expresar (índices con `NULLS NOT DISTINCT`, índices parciales,
   `CHECK`, columnas generadas de PostGIS) se escriben a mano en la migración, se documentan en
   `CLAUDE.md` y, si `migrate diff` propone borrarlos, se agregan a la lista de
   `scripts/lib/migration-tools.ts`.
5. Datos de referencia nuevos van en `prisma/seed.sql` (idempotente, `ON CONFLICT`); CI lo corre
   dos veces.

## 4. CI

`.github/workflows/ci.yml` corre en cada PR a `main` y en cada push a `main`:

| Job | Qué comprueba |
|---|---|
| Build, tests y lint | `npm ci`, `prisma generate`, `npm run build`, `npm run lint:check` (sin `--fix`), `npm test` |
| Migraciones | las de `main` no se modificaron y las nuevas van al final (`db:check-migrations`), todas corren sobre un Postgres + PostGIS vacío, el resultado coincide con `schema.prisma` (`db:check-drift`) y `seed.sql` corre dos veces sin error |

Para que nadie mergee con CI en rojo, activá en GitHub una regla de protección de `main`
(Settings → Branches): PR obligatorio, una aprobación y los dos jobs como checks requeridos.
