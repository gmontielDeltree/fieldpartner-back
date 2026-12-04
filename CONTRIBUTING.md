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
  público: las cuentas las crea un `GENERAL_ADMIN` desde el backoffice, y en una base vacía no
  hay ninguno. El primero se crea con:

  ```bash
  # dry run: muestra qué va a crear
  npm run db:bootstrap-admin -- --email=vos@ejemplo.com --password='Temporal#2026'
  # escribe
  npm run db:bootstrap-admin -- --email=vos@ejemplo.com --password='Temporal#2026' --apply
  ```

  Crea una cuenta Cat A activa (licencia por 10 años, sociedad, contrato societario "1") y tu
  usuario `GENERAL_ADMIN` con todos los menús. Si tu email ya existe en Cognito, usa ese usuario
  y su contraseña (`--password` no hace falta); si no, lo crea con la contraseña temporal y el
  primer login te pide una nueva. Con eso entrás al front y al backoffice, y desde el
  backoffice creás las demás cuentas. Opciones: `--name`, `--account`, `--country` (AR),
  `--tax-code`; solo corre contra una base local. El id de cuenta que imprime es el que va en
  `prisma/test-data.sql`.
- **Menús.** `menu_modules` no está en `seed.sql`: se importa de CouchDB con
  `COUCHDB_URL=… npm run import:couch-menus -- --apply` (pedí la URL) o se copia de la base de
  otra persona. Sin menús el front entra pero no muestra opciones. Si los cargás después del
  bootstrap, dátelos con:

  ```sql
  INSERT INTO user_menu_permissions ("userId", "menuModuleId")
  SELECT u.id, m.id FROM users u CROSS JOIN menu_modules m WHERE u.email = 'vos@ejemplo.com'
  ON CONFLICT DO NOTHING;
  ```
- Para probar endpoints: la colección de [Bruno](https://www.usebruno.com/) está en `bruno/`
  (entorno `local`).

## 2. Flujo de trabajo

- Todo trabajo sale de una tarjeta del tablero Jira **KAN**. Si no existe, se crea (antes
  buscá que no esté). Acceso, estados y cómo conectar tu IA: § 5.
- Una rama por tarjeta desde `main` actualizado: `feat/kan-<n>-<tema>`, `fix/kan-<n>-…` o
  `chore/kan-<n>-…`. Commits con el número de la tarjeta (`feat(kan-80): …`).
- Antes de cambiar `schema.prisma` o crear una migración, avisá al resto: dos ramas con
  migraciones a la vez se pisan (ver § 3).
- **Nada se pushea directo a `main`** (está protegida, ver § 4). Pusheás tu rama y abrís un PR
  a `main`. Lo revisa otra persona y se mergea desde GitHub cuando CI está en verde y tiene la
  aprobación. Si `main` avanzó, actualizá tu rama (`git merge origin/main`) antes de mergear.
- Después del merge, borrá la rama y bajá `main` (`git switch main && git pull`).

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

`main` está protegida en GitHub (Settings → Branches):

- PR obligatorio, con una aprobación de otra persona; si después se pushean commits nuevos, la
  aprobación se descarta;
- los dos jobs (`Build, tests y lint` y `Migraciones`) son checks requeridos y la rama tiene que
  estar al día con `main`;
- no se permite force push ni borrar `main`.

Así ninguna migración rota ni ningún test en rojo llega a la base de nadie.

## 5. Jira (tablero KAN)

El tablero es el proyecto **KAN** de `https://fieldpartner.atlassian.net`. Lo comparten el back,
el front, el backoffice y license-manager.

### Acceso

- Cada persona entra con **su propia cuenta de Atlassian**. Un admin del sitio la invita
  (Administración → Usuarios → Invitar) con acceso a Jira, y queda con permiso en el proyecto KAN.
- **No se comparten cuentas, contraseñas ni API tokens.** Todo lo que hace tu IA en Jira queda a
  tu nombre, así se sabe quién movió o comentó cada tarjeta.

### Conectar tu IA

La forma recomendada es el **servidor MCP oficial de Atlassian**. Se autoriza con OAuth desde el
navegador y no hay que guardar ningún secreto:

- **Claude Code:** `claude mcp add --transport http atlassian https://mcp.atlassian.com/v1/mcp`.
  Después corré `/mcp` dentro de Claude Code y autorizá con tu cuenta. Desde claude.ai también
  está el conector de Atlassian.
- **Otros agentes** (Codex, Cursor, Copilot…): configurá el mismo servidor MCP si el agente
  soporta MCP remoto con OAuth. Si no, usá un **API token personal**, que se crea en
  `https://id.atlassian.com/manage-profile/security/api-tokens`. Guardalo en tu entorno o en el
  gestor de secretos del agente, nunca en el repo. Revocalo si dejás de usarlo.

El cloudId que piden las herramientas es `fieldpartner.atlassian.net`.

### Tarjetas

- **Antes de crear una tarjeta, buscá** por título o tema que no exista otra. Si existe, se
  trabaja sobre esa.
- **Tipos:** Epic, Tarea, Historia y Subtarea (su padre es la Tarea).
- **Epics donde suele caer el trabajo:**

  | Epic | Tema |
  |---|---|
  | KAN-63 | fieldparner_frontend sobre fieldpartner-back |
  | KAN-8 | seguridad del back |
  | KAN-10 | deuda técnica |
  | KAN-56 | license-manager sobre fieldpartner-back |

- **Label por proyecto:** `back`, `front`, `backoffice`, `licence-manager`. Si una tarjeta
  toca dos proyectos, lleva los dos labels.
- **Decisiones de diseño:** las que se toman en el chat con la IA o entre nosotros se dejan
  como comentario en la tarjeta. Es la única memoria que comparten todas las IAs.

### Estados

| Estado | Cuándo | Transition id (para agentes) |
|---|---|---|
| Por hacer | tarjeta creada, nadie la tomó | 11 |
| En curso | empezaste: **asignátela** para que no la tome otro | 21 |
| En revisión | PR abierto, o mergeado y esperando prueba manual | 31 |
| Finalizado | probada y en `main` | 41 |

Al pasar a **En revisión**, dejá un comentario con:
- la rama y los commits;
- las migraciones nuevas, si hay;
- qué se probó (build, tests, lint, prueba manual);
- qué queda pendiente.

Si queda trabajo para después, se abre otra tarjeta y se enlaza.
