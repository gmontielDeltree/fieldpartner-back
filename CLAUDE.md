# CLAUDE.md — fieldpartner-back

Instrucciones para cualquier agente que trabaje en este backend (NestJS + Prisma + PostgreSQL).
Complementa el `CLAUDE.md` del workspace (`../CLAUDE.md`) y la guía de seguridad
`.claude/claude-security-guidance.md.md`, que es **obligatoria**. El entorno local, el flujo de
ramas y PR, las migraciones y CI están en `CONTRIBUTING.md`; `AGENTS.md` es la entrada para
otras IAs (KAN-80).

El código (modelos, enums, carpetas, DTOs, nombres de métodos) va en **inglés**.
Los mensajes de error para el usuario final pueden ir en español.

---

## 1. Estructura de un módulo (referencia: `src/account/`)

```
src/<dominio>/
  <dominio>.module.ts         # importa PrismaModule; registra controller, service, repository, business
  <dominio>.controller.ts     # HTTP: rutas, guards, @Roles, ownership, parseo de params/query
  <dominio>.service.ts        # orquesta: 404s, delega en repository o business
  <dominio>.repository.ts     # ÚNICO lugar con acceso a Prisma para CRUD simple
  businessLogic/
    <dominio>.business.ts     # reglas de negocio multi-entidad, $transaction, integraciones (Cognito)
    <dominio>.business.spec.ts
  dto/
    create-<dominio>.dto.ts   # input, class-validator
    update-<dominio>.dto.ts   # PartialType(Create...) salvo campos inmutables
    <dominio>.dto.ts          # respuesta: interface + <DOMINIO>_SELECT (+ mapper toX() si hace falta)
```

Responsabilidad de cada capa:

| Capa | Hace | NO hace |
|---|---|---|
| Controller | Rutas, `@UseGuards(RolesGuard)`, `@Roles`, chequeo de ownership con `req.caller`, delega en el service | Lógica de negocio, acceso a Prisma |
| Service | Fachada: `findOne` + `NotFoundException`, delega CRUD en repository y reglas en business | Queries Prisma directas, llamadas a Cognito |
| Repository | Queries Prisma con `select` de respuesta | Reglas de negocio, excepciones HTTP |
| Business (`businessLogic/`) | Validaciones de negocio, `$transaction` sobre varias entidades, integraciones externas con acción compensatoria (ver `AccountBusiness.executeCreate`) | Manejo HTTP |

- **Cuándo hace falta `businessLogic/`:** si la operación toca más de una entidad, usa
  `$transaction`, llama a un servicio externo (Cognito, S3…) o tiene reglas según rol o categoría.
  Un catálogo con CRUD plano (country, crop, type-device…) puede omitirlo.
- **Prisma solo se inyecta en `*.repository.ts` y `businessLogic/*.business.ts`.**
  Un service que inyecta `PrismaService` es un error de estructura.
- Los errores de negocio usan `BusinessException` + `BusinessErrorCode`
  (`src/common/exceptions/business.exception.ts`). Los errores de Prisma (P2002 → 409,
  P2025 → 404, P2003 → 409 `RECORD_IN_USE` en un `DELETE` —el registro sigue referenciado— y 400
  `INVALID_REFERENCE` en el resto) los traduce el `GlobalExceptionFilter`; no hace falta atraparlos
  a mano salvo para dar un mensaje más específico: `deleteUnlessInUse(() => repo.remove(id),
  '<mensaje>')` (`common/exceptions/in-use.ts`) da 409 `RECORD_IN_USE` (o el código que se le pase)
  con un mensaje en español y sin ids. Nada de `ConflictException` con texto en inglés: el filtro
  la contestaría como `DUPLICATE_ENTRY`.
- Al agregar un módulo: registrarlo en `app.module.ts` y actualizar la lista de módulos del
  `CLAUDE.md` del workspace.

## 2. Seguridad — checklist por endpoint

El `JwtAuthGuard` es global (APP_GUARD): todo endpoint exige token salvo `@Public()`.
**Autenticado no significa autorizado.** Cada controller nuevo o modificado debe cumplir:

1. **Roles explícitos.** `@UseGuards(RolesGuard)` en el controller y `@Roles(...)` a nivel clase
   y/o método. Ningún endpoint de escritura queda sin `@Roles`.
   - **Catálogos globales** (country, category, entity-category, crop, movement-type, input-type, licence-type,
     type-device, system, feature-module, menu-module, zip-code y los futuros): lectura `GET` para usuarios autenticados; `POST`/`PATCH`/`DELETE`
     solo `@Roles(UserRole.GENERAL_ADMIN)`.
     Las FK hacia un catálogo son `RESTRICT` (nunca el `SET NULL` que Prisma pone por defecto en una
     relación opcional) y borrar una entrada en uso da 409 `CATALOG_IN_USE` con un mensaje en
     español (`deleteUnlessInUse(..., BusinessErrorCode.CATALOG_IN_USE)`). Las referencias por
     código, sin FK, se revisan antes de borrar: el `countryCode` de cuentas, licencias, sociedades,
     depósitos, terceros y órdenes de compra, y el código de `entity-category` en terceros y cartas
     de porte. Lo cubre `src/auth/catalog-in-use.spec.ts`; todo catálogo nuevo se agrega ahí.
     Excepción: los permisos de menú (`user_menu_permissions`) se borran en cascada con su menú.
     No confundir `category` (categorías de **insumos**, `Input.categoryId`) con
     `entity-category` (categorías de **terceros**: contratista, proveedor…; las apps la
     buscan por `code`, el `idCategory` de CouchDB) (KAN-70).
   - **Datos de una cuenta** (accounts, users, fields, deposits…): `GENERAL_ADMIN` ve todo;
     `ADMIN` y los usuarios comunes solo lo suyo.
2. **Ownership / IDOR.** Todo `:id` que pertenezca a una cuenta se valida contra
   `req.caller.accountId` (ver `AccountController.assertOwnership` y el scoping de
   `UsersService`). Los listados se filtran por cuenta en la query, no después.
   - **Datos por cuenta (patrón de referencia: `src/zone/`):** controller con
     `@UseGuards(RolesGuard)` + `@Roles(...ACCOUNT_DATA_ROLES)` a nivel clase (sin eso el guard
     no resuelve `req.caller`). Helpers en `src/auth/account-scope.ts`:
     `resolveTargetAccount(caller, query.accountId)` para listar/crear (GENERAL_ADMIN elige la
     cuenta con `?accountId=` — `AccountScopeQueryDto` —, el resto queda forzado a la suya y
     otra cuenta da 403) y `accountFilter(caller)` para get/patch/delete por id: el repository
     hace `findFirst({ id, accountId })` y otra cuenta da **404**. El `accountId` no va en los
     DTOs de input.
   - **Referencias a otras entidades de la cuenta** (`zoneId`, `fieldId`, `replacementId`…)
     se validan contra la misma cuenta en `businessLogic/` (ver `CampaignBusiness`); si no, se
     cuelga un registro de otra cuenta por id.
   - **Insumos de plataforma** (`Input.accountId = null`): los lee cualquier autenticado, solo
     GENERAL_ADMIN los escribe (`InputBusiness`).
3. **El rol y la cuenta salen de `req.caller`** (resuelto por `RolesGuard` desde la DB o desde
   claims firmados). Nunca del body, query ni headers. Los DTOs de input no aceptan `role`,
   `accountId` ni `isAdmin` salvo que el business los valide contra el caller.
4. **DTOs de input** con class-validator para body, params y query. Nada de `any`. El
   `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`) rechaza campos desconocidos:
   el DTO es el contrato con el front.
5. **DTOs de respuesta.** No devolver entidades crudas: el repository usa `select` con la
   constante `<DOMINIO>_SELECT` del DTO de respuesta (patrón `LicenceTypeDto`,
   `AccountSummaryDto`, `AccountDetailDto`). Nunca exponer `cognitoId`, `activeSessionId`,
   tokens ni columnas internas.
6. **Unicidad.** `@unique` solo sobre una clave de negocio real. Un campo que clasifica (tipo,
   label, unidad) no es único. Caso real: `LicenceType.label` (C/L/H) se marcó `@unique` por
   error y hubo que revertirlo.
7. **Canal.** Las operaciones de administración de plataforma (las que exigen
   `GENERAL_ADMIN`) llevan además `@Channels(Channel.Backoffice)`. El canal de un token sale
   de su `client_id` **firmado** (un app client de Cognito por frontend, ver `CognitoClients`
   y `ChannelGuard`), nunca del header `channel`: el header solo elige el app client al
   loguearse y nadie lo verifica después.
8. **Throttling** más estricto (`@Throttle`) en endpoints sensibles o costosos (auth, altas
   que llaman a Cognito). El límite es por IP **y por ruta**. En `/auth`: 10/min en lo que prueba
   una contraseña o un código o manda un email (login, complete-new-password, forgot/confirm…) y
   60/min en `refresh` y `check-email`, que los fronts llaman solos (`src/auth/auth.throttle.spec.ts`).
9. **Secretos** solo desde env; nunca loguear tokens, passwords ni respuestas de Cognito.

### Auth (KAN-66)

- `AuthService` es fachada; las reglas del login están en `auth/businessLogic/auth.business.ts`
  y las queries en `auth.repository.ts`. Todas corren **después** de que Cognito aceptó la
  contraseña (no revelan nada de la cuenta a quien no la sabe).
- **No hay registro público**: `/auth/register` del legacy está deprecado. Cuentas y usuarios se
  crean desde el backoffice o por el ADMIN de la cuenta (`POST /users`, AdminCreateUser →
  contraseña temporal → `complete-new-password`). `/auth/confirm` y
  `/auth/resend-verification-code` quedan para los usuarios de Cognito creados con SignUp que no
  confirmaron el email: el login les responde 403 `USER_NOT_CONFIRMED`.
- Login: cuenta `ACTIVE` y permitida en el canal; usuario no `INACTIVE`/`SUSPENDED`/`CANCELLED`.
  En `fieldpartner_front` además: licencia `ACTIVE` y vigente (el `endDate` cuenta el día
  entero) y lugares de la licencia (`activeUsersAllowed`). El primer login pasa el usuario de
  `PENDING` a `ACTIVE` y ocupa un lugar, bajo `FOR UPDATE` de la licencia.
- **Sesión única** en `fieldpartner_front` (`auth/session.ts`): el login guarda el `origin_jti`
  del token en `User.activeSessionId`; un token de una sesión anterior recibe 401
  `SESSION_REPLACED` en cada request (`JwtStrategy`) y al renovar (`/auth/refresh`). Con el app
  client compartido (canal desconocido) aplica a todos menos `GENERAL_ADMIN`, que también usa el
  backoffice. Sin `origin_jti` (revocación de tokens apagada en el pool) no se aplica y se avisa
  en el log. El `logout` solo borra la sesión si es la suya.
- Cada request autenticado hace una lectura de `users` por `cognitoId` (sesión, estado del
  usuario, de la cuenta y de la licencia): un usuario o cuenta desactivados pierden el acceso en el
  request siguiente (401 `USER_INACTIVE` / `ACCOUNT_INACTIVE`), no cuando vence el token. Con la
  misma regla de licencia del login (`licenceRuleApplies` en `auth/session.ts`: canal
  `fieldpartner_front`, o canal desconocido y usuario no `GENERAL_ADMIN` de una cuenta Cat A), una
  licencia suspendida, inactiva o vencida corta la sesión abierta con 401 `LICENCE_EXPIRED`, en cada
  request y en `/auth/refresh`.
- Primer ingreso (`NEW_PASSWORD_REQUIRED`): cuando Cognito acepta la contraseña temporal, el login
  revisa cuenta, canal, usuario, licencia y lugar (`assertCanCompleteLogin`) **antes** de devolver el
  desafío: si no va a poder entrar, no llega a elegir una contraseña nueva.
- Errores de Cognito con código propio (`USER_NOT_CONFIRMED`, `INVALID_CODE`, `CODE_EXPIRED`,
  `TOO_MANY_ATTEMPTS`, `EMAIL_NOT_VERIFIED`…). `forgot-password` y `resend-verification-code`
  contestan lo mismo para un email que no existe, y un código contra un email que no existe da
  `INVALID_CODE`: son públicos y no deben listar emails. `complete-new-password` responde
  `PASSWORD_POLICY_VIOLATION` o `CHALLENGE_EXPIRED` (la sesión del desafío dura unos minutos y es
  de un solo uso: el front vuelve al login).
- **Permisos de menú (KAN-57):** tabla `user_menu_permissions` (usuario × `menu_modules.id`,
  cascade en las dos FK). El login devuelve `menuIds`. El primer ADMIN de una cuenta recibe todos
  los menús al crearla; después el ADMIN asigna menús a los usuarios que crea
  (`POST /users` con `menuIds`) y los reemplaza enteros con `PUT /users/:id/permissions`.
  `GET`/`PATCH /users/me` son para cualquier rol (perfil propio y menú al recargar); el resto de
  `/users` es solo para GENERAL_ADMIN y ADMIN, con scoping por cuenta. Un id de menú inexistente
  da 400 `INVALID_REFERENCE` con `details.menuIds`. No hay importador de `modules-users`: Postgres
  arranca de cero.
- **Baja de usuarios (KAN-68):** `POST /users/:id/deactivate` deshabilita en Cognito
  (`AdminDisableUser`), deja el estado `INACTIVE` (libera el lugar de la licencia), borra la sesión
  única y cierra las sesiones (`AdminUserGlobalSignOut`). No se borra nada y es idempotente. Nadie
  se desactiva a sí mismo (403 `CANNOT_DEACTIVATE_SELF`) y un ADMIN no desactiva a un
  GENERAL_ADMIN. `POST /users/:id/reactivate` rehabilita en Cognito y deja `PENDING`: el próximo
  login vuelve a ocupar un lugar con el control de cupo. Solo desde `INACTIVE` (`SUSPENDED` y
  `CANCELLED` → 409 `INVALID_USER_STATE`). Cognito va primero; si falla la base, se revierte.
  `SUSPENDED` y `CANCELLED` son estados reservados que nadie escribe: `deactivate` sobre ellos también da 409
  `INVALID_USER_STATE` (no se «lavan» a `INACTIVE`).
- **Estado de la cuenta y licencia (decisión del 03-12-2026, `account/businessLogic/account-state.rules.ts`):**
  `PATCH /accounts/:id` valida la transición de `status` (`PENDING` → `ACTIVE`|`CANCELLED`; `ACTIVE` →
  `INACTIVE`|`SUSPENDED`|`CANCELLED`; `INACTIVE`/`SUSPENDED` → `ACTIVE`|`CANCELLED`; `CANCELLED` terminal; el mismo
  estado no cambia nada; si no, 409 `INVALID_ACCOUNT_STATE_TRANSITION` con `{ from, to, allowed }`).
  `PATCH /accounts/:id/licence` (GENERAL_ADMIN, backoffice): `endDate` posterior a hoy (400
  `LICENCE_END_DATE_INVALID`), `activeUsersAllowed` no menor a los `ACTIVE` (409 `LICENCE_SEATS_IN_USE`, con la
  licencia `FOR UPDATE` como en el login) y `status` `ACTIVE` ↔ `SUSPENDED` / `INACTIVE` (409
  `INVALID_LICENCE_STATE_TRANSITION`); `EXPIRED` no se guarda, se calcula por fecha. `amountLicencesAllowed`
  (lugares del licenciador) no baja del lugar asignado más alto, sea de `licence_assignments` (KAN-60) o de
  `licence_seats` (409 `LICENCE_SEATS_IN_USE`). Una cuenta
  `CANCELLED` no admite cambios de licencia (409 `ACCOUNT_CANCELLED`); se bloquea la cuenta y después la licencia.

### Licenciador (`licence_front`)

- **Hay dos implementaciones de los lugares** (integración del 11-12-2026): `/licence-assignments` (KAN-60, la
  referencia del equipo: cada lugar crea la cuenta Cat A del productor; ver § Prisma) y `/licence-seats` (la de
  abajo, anterior). Quedaron las dos funcionando y **no se ven entre sí** (tablas `licence_assignments` y
  `licence_seats`); falta decidir con el front del licenciador cuál queda. Las categorías son una sola: las de
  KAN-74 (`/cooperative-categories`, `src/cooperative-catalog/`). `PATCH /accounts/:id/licence` mira las dos tablas
  para no bajar `amountLicencesAllowed` de un lugar asignado.
- Al licenciador entran todos los roles de una cuenta Cat B/C (KAN-60: leen todos, escribe el `ADMIN`), salvo los
  administradores de un lugar de `/licence-seats`: son usuarios del licenciado dentro de la cuenta de la
  cooperativa y el login los rechaza (403 `ACCOUNT_CHANNEL_NOT_ALLOWED`, `AuthBusiness.loginUserAllowedIn`).
- `/licence-seats` (`GET`, `GET|PUT /:seatNumber`, `POST /:seatNumber/release`) son los
  lugares de la licencia de la cuenta (antes `licences-use` y `/licence-usage`): `GENERAL_ADMIN` o `ADMIN`,
  canales `licence_front` y `backoffice`, cuenta por `resolveTargetAccount`. La licencia es la `ACTIVE` de la
  cuenta (o la más reciente) y tiene `amountLicencesAllowed` lugares 1..N; un lugar sin fila o `RELEASED` está
  disponible. Asignar (licencia vigente, si no 409 `LICENCE_EXPIRED`) guarda el licenciado, la zona (`/zones`, las
  operativas de la cuenta, no las `/cooperative-zones` de KAN-74) y la
  categoría (`/cooperative-categories` de KAN-74, código único por cuenta) de la misma cuenta, y crea el administrador del
  licenciado: AdminCreateUser con contraseña temporal + usuario `USER` `PENDING` de la licencia con todos los
  menús (compensa en Cognito si falla la base). Mismo email = se conserva; otro email = el anterior queda
  `INACTIVE` y se crea el nuevo. Liberar deja el usuario `INACTIVE` y borra el licenciado; el lugar `RELEASED`
  conserva el vínculo con ese administrador, y volver a asignarlo al mismo email lo reactiva (Cognito habilitado,
  `PENDING`) en vez de dar 409 `EMAIL_ALREADY_REGISTERED`. Desde `/users`: desactivar al administrador de un lugar
  `ASSIGNED` da 409 `LICENCE_SEAT_ADMIN` (se libera desde el licenciador, que decide qué pasa con los datos del
  licenciado) y reactivar al de un lugar liberado también (vuelve solo con su lugar). Las escrituras
  bloquean la licencia (`FOR UPDATE`); deshabilitar en Cognito al reemplazado/liberado va después del commit y es
  best-effort (la base ya lo bloquea). Ese usuario no entra a ningún front (`fieldpartner_front` solo acepta
  Cat A): KAN-60 lo resolvió del otro modo, con una cuenta Cat A propia del licenciado (`/licence-assignments`).

## 3. Prisma

- `schema.prisma` es la fuente de verdad. Cambio de schema → migración nueva en
  `prisma/migrations/` (nunca editar una ya aplicada o pusheada) → `npm run prisma:generate`.
  La migración se crea con `npm run db:new-migration -- <descripcion>` (timestamp posterior a
  la última y sin el `DROP INDEX "stocks_identity_key"`), **no** con `prisma migrate dev`.
  `npm run db:check-drift` compara la base con el schema y `npm run db:check-migrations --
  origin/main` verifica que la rama no toque migraciones de main; CI corre los dos
  (`.github/workflows/ci.yml`). Un objeto escrito a mano que `migrate diff` proponga borrar
  se agrega a la lista de `scripts/lib/migration-tools.ts`. Detalle en `CONTRIBUTING.md` § 3.
- **Nombres únicos sin distinguir mayúsculas:** índices únicos sobre `lower(...)` escritos a mano en
  la migración (Prisma no los expresa y `migrate diff` no los ve, así que no hace falta sumarlos a
  `migration-tools.ts`): `zones_accountId_name_key` (`accountId`, `lower(name)`),
  `crops_descriptionES_key` (`lower("descriptionES")`) y `movement_types_name_key` (`lower(name)`;
  el front compara los tipos de movimiento por nombre). `seed.sql` usa `ON CONFLICT DO NOTHING` sin
  target para no chocar con un cultivo o tipo que ya exista con otro id. La API responde 409
  `DUPLICATE_ENTRY` con un mensaje que dice qué se repite (`writeUnlessDuplicate`,
  `common/exceptions/duplicate.ts`).
- Ids: `String @id @default(uuid())`, salvo catálogos existentes con `Int autoincrement`
  (`InputType`). El id lo genera la DB; el front no lo envía.
  **Única excepción:** `MenuModule.id` es un `Int` elegido por el admin (sin autoincrement)
  porque los permisos de usuario y el sidebar del front lo referencian; es inmutable (no está
  en el DTO de update).
- Claves de negocio que las apps usan para buscar un registro de catálogo son inmutables:
  quedan fuera del DTO de update (`OmitType`), como `EntityCategory.code` (el front busca
  `CONTRACTOR` / `AGRONOMIST`). Un PATCH que las mande da 400.
- Nombres de modelo: no usar nombres que choquen con NestJS (`Module` → `FeatureModule`).
- Importación desde CouchDB: `scripts/` (fuera de la estructura de módulos, usan Prisma directo;
  `tsconfig.build.json` los excluye para que `nest build` deje `dist/main.js`, y corren con ts-node).
  `npm run import:couch-menus` trae system/modules/menu-modules: dry-run por defecto, `-- --apply`
  para escribir, idempotente; necesita `COUCHDB_URL` (y `COUCHDB_DB_SUFFIX=_stg` para staging).
  `npm run import:couch-fields` trae campos y lotes (KAN-65), mismas reglas; ver § PostGIS.
  `import:couch-accounts`, `-campaigns`, `-catalogs` y `-activities` traen cuentas/licencias/usuarios
  (sin tocar Cognito), zonas/campañas, catálogos de la cuenta y ciclos/plan/labores/ejecuciones:
  mismas reglas, ids determinísticos (`stableId` del `_id` viejo, sin columnas de enlace), una
  transacción por cuenta. Matriz, orden, reglas de estado y riesgos en `docs/migracion-de-datos.md`;
  se prueban con `npm run couch:fake` (fixture `scripts/fixtures/couchdb.json`), nunca contra producción.
- **Códigos postales (`/zip-codes`, KAN-76):** catálogo global (ex CouchDB `zip-code-arg` / `zip-code-pry`).
  `GET /zip-codes?countryCode=AR&code=7000` devuelve las localidades de ese código (país ISO de 2 letras y código,
  los dos obligatorios, en mayúsculas; a lo sumo 50 filas): no se lista el catálogo entero. Un código cubre varias
  localidades, así que la clave es país + código + localidad + provincia. Se carga con
  `npm run import:couch-zip-codes` (dry-run por defecto, `-- --apply`, idempotente con `skipDuplicates`; solo
  `zip-code-pry` lleva `COUCHDB_DB_SUFFIX`, como lo leía el front). Brasil no está: el front usa viacep.
- **Numeradores (`/numerators`, KAN-71):** `POST /numerators/:type/take` reserva el número
  con un solo `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` (atómico, sin carreras, crea el
  numerador la primera vez); `GET /numerators/:type/peek` solo muestra el próximo. No hay
  importador desde CouchDB (decisión del usuario): cada cuenta arranca en 1 en Postgres.
- **Stock (`/stocks`, `/stock-movements`, KAN-71):** módulo `src/stock/`.
  Postgres arranca de cero (sin importador). Tres tablas:
  - `stocks`: el saldo, una fila por cuenta + ítem (`inputId` para SUPPLY, `cropId` para CROP;
    CHECK) + campaña + zafra + depósito + ubicación + número de lote, con `currentStock` y
    `reservedStock` en `Decimal(18,4)`. La identidad es el índice único `stocks_identity_key`
    **con `NULLS NOT DISTINCT`**, escrito a mano en la migración: Prisma no lo expresa y
    `migrate diff` propone borrarlo. Es un error: sacarlo a mano, igual que con PostGIS.
  - `stock_movements`: un solo libro para insumos y granos (ya no hay `crop_movements` ni
    `crop_deposits`). Cada cambio de `currentStock` deja su movimiento en la misma
    transacción. Los movimientos son **inmutables**: para deshacer uno se registra el
    contrario. `sourceType`/`sourceId` apuntan al documento que lo generó (que puede seguir en
    CouchDB) y `groupId` une las patas de una transferencia o transformación.
  - `crop_balances`: lo comprometido (contratos) y lo entregado (certificados) por campaña +
    zafra + cultivo. No tiene rutas propias: lo escriben solo el contrato de venta
    (`StockBusiness.commitCropWithin`) y el certificado de depósito (`deliverCropWithin`), dentro de
    su transacción (KAN-73 sacó `POST /crop-balances/commit` y `/deliver`). El stock actual de un grano **no se guarda**: es la suma de sus filas de
    `stocks` (`GET /stocks/crop-summary`).
  - Toda escritura pasa por `StockBusiness` en un `$transaction`: asegura la fila
    (`INSERT … ON CONFLICT DO NOTHING`), la bloquea (`FOR UPDATE`, **siempre en el orden de
    `stockKeyText`** para no armar deadlocks en transferencias y transformaciones), aplica las
    reglas de `stock.rules.ts` y graba los movimientos. Un egreso solo deja el stock bajo cero
    si el depósito tiene `isNegative` (si no, 409 `INSUFFICIENT_STOCK`); `releaseReserved`
    libera la reserva con el egreso. La dirección no se valida contra `movement_types.stockSum`
    (la cosecha usa "Labores" como ingreso).
- **Recursos de la cuenta (KAN-72):** `/labor-services`, `/origin-destinations` (`?q=` busca por
  prefijo del nombre, sin distinguir mayúsculas), `/cost-expenses` (código único por cuenta),
  `/vehicle-types` y `/vehicles`, todos con el scoping de `src/zone/`. Costos y tipos de vehículo
  son **por cuenta** (en CouchDB eran globales; decisión del usuario). El vehículo guarda su tipo
  como **texto** (`vehicleType`): `vehicle_types` es solo la lista de sugerencias del formulario y
  las apps comparan por nombre (los acoplados son los "Acoplado"). Mantenimientos y
  especificaciones son filas hijas que, si vienen en el body, se reemplazan enteras en la misma
  escritura; las fechas van como `YYYY-MM-DD` (columnas `DATE`) y los archivos como
  `{originalName, uniqueName}` (la subida sigue por la API de imágenes). Patente única por cuenta.
- **Terceros (KAN-72):** `/social-entities` (`?category=<código>` filtra por EntityCategory), con el
  scoping de `src/zone/`. Necesitan `fullName` o `businessName`; `categories` son códigos de
  `entity_categories` (los desconocidos dan 400). CUIT (`taxCode`) y documento son únicos por cuenta
  (P2002 → 409; varios `null` conviven). Las FK que apuntan a un tercero (órdenes, salidas de campo,
  contratos) son `RESTRICT`: borrar uno en uso da 409 `RECORD_IN_USE` desde el servicio.
- **Órdenes de compra (KAN-72):** `/purchase-orders` (`?orderNumber=` busca por número). El alta toma
  el número del numerador PURCHASE_ORDER **dentro de la misma transacción** que escribe la orden y
  sus líneas (`NumeratorRepository.takeNext(..., tx)`; si falla, el número vuelve con el rollback).
  Los totales (subtotal, IVA, otros, total) los calcula siempre el back desde las líneas y los
  porcentajes; el body no los acepta. Mandar `items` en el PATCH reemplaza todas las líneas. El
  proveedor tiene que ser un tercero de la cuenta y los insumos de la cuenta o de la plataforma; los
  datos del proveedor (nombre, domicilio, logo…) son una copia al momento de la orden.
  Arranca de cero, sin importador.
- **Órdenes de retiro (KAN-72):** `/withdrawal-orders` (`?orderNumber=`, `?campaignId=&fieldName=&contractorId=`
  para la orden de labor de una actividad), `GET|POST /withdrawal-orders/:id/withdrawals` (historial / confirmar
  un retiro) y `DELETE`; no hay PATCH. Cada operación es **una** transacción sobre la orden, sus líneas, su
  historial y el stock, vía `StockBusiness.reserveWithin` / `moveWithin` (métodos que corren en la
  transacción del que llama):
  - alta: número del numerador `CLIENT` + orden + líneas + reserva de lo pendiente de cada línea (una línea
    puede nacer retirada: la orden de labor impresa desde una actividad);
  - confirmar: bloquea la orden (`FOR UPDATE`), cada línea a lo sumo lo pendiente (409
    `WITHDRAWAL_EXCEEDS_PENDING`; completada → 409 `WITHDRAWAL_ORDER_COMPLETED`), egreso "Orden de Retiro"
    que libera la reserva (`sourceType` `WITHDRAWAL_ORDER`, `sourceId` = id de la orden), retirado, historial
    y estado (`COMPLETED` solo con **todas** las líneas retiradas, `PARTIAL` en el medio). Sin stock y sin
    negativo en el depósito, 409 `INSUFFICIENT_STOCK` y no se retira **nada** (antes el front retiraba las
    líneas que podía). `skipStock` no mueve stock (la ejecución de la actividad ya lo movió) pero libera la reserva de lo retirado;
  - borrar: libera lo pendiente y borra (líneas e historial en cascada; los movimientos quedan). Una orden
    `COMPLETED` no se borra (409 `WITHDRAWAL_ORDER_COMPLETED`) ni la reserva de una labor programada (409
    `WITHDRAWAL_ORDER_OF_ACTIVITY`: la maneja la labor, con `removeWithin`).
  La fila de stock de una línea es la de `StockRepository.findMatchingSupplyStock` (la regla de
  `getMatchingSupplyStocks` del front: mismo insumo y depósito, ubicación y lote si los trae, primero la
  campaña de la orden y después el mayor disponible) o, si no hay, la de la línea con la campaña de la orden.
  Cantidades en `Decimal(18,4)`, números en la API. Arranca de cero, sin importador.
- **Salidas de campo (KAN-72):** `/exit-fields` (`?campaignId=&cropId=&zafra=`); solo alta y lectura (no
  hay PATCH ni DELETE: la salida ya sacó el grano, un error se corrige con un ajuste de stock). El alta es
  **una** transacción: el documento + el egreso "Salida de Campo" del peso neto (`sourceType` `FIELD_EXIT`,
  `sourceId` = id de la salida, `fieldId`/`lotId` como origen) de la fila CROP campaña + zafra + cultivo +
  depósito, sin ubicación, vía `StockBusiness.moveWithin`. Sin stock y sin negativo, 409 `INSUFFICIENT_STOCK`
  y no queda nada. Los pesos los calcula el back (`exit-field.rules.ts`): neto = bruto − tara (tara mayor o
  neto 0 → 400 `INVALID_WEIGHT`), merma total = suma de porcentajes hasta 100, `kgNet` = neto − merma.
  Campaña con zafras → la zafra es obligatoria y de la campaña (400 `ZAFRA_REQUIRED` / `INVALID_REFERENCE`).
  El destino es **texto** (como el tipo de vehículo). Vehículos y terceros se validan contra la cuenta; las FK
  a vehículos son `RESTRICT` y borrar un vehículo en uso da 409 desde `VehicleService`.
- **Sociedades, contratos societarios y unidades productivas (KAN-73):** `/companies`,
  `/corporate-contracts` (`?code=`) y `/productive-units`, con el scoping de `src/zone/`. Una cuenta
  tiene **varias** sociedades (CUIT único por cuenta); la primera es la que se crea con la cuenta
  (Cat A) y es la que devuelven el detalle de la cuenta (`company`) y el login (`accountLogo`).
  El logo es el nombre del archivo (`companyLogo`, texto). El contrato societario tiene un código
  que escribe el usuario (único por cuenta e inmutable) y sus sociedades con el porcentaje (filas
  hijas que se reemplazan enteras en la misma escritura; cada una una vez, mayor a 0 y en total
  hasta 100 → 400 `PARTICIPATION_EXCEEDED`). El alta de una cuenta Cat A crea además el contrato
  `1` con su sociedad al 100 %. La unidad productiva agrupa campos de la cuenta (nombre y hectáreas
  salen del campo); un campo archivado puede quedar en la unidad pero no agregarse. Sociedades,
  campañas y campos se validan contra la cuenta; borrar una sociedad en uso da 409.
- **Contratos de venta de cereal (KAN-73):** `/contract-sale-cereals` (`?contractNumber=`, `?campaignId=`),
  `PATCH /contract-sale-cereals/:id` y `PATCH /contract-sale-cereals/:id/delivery-dates/:dateId` (seguimiento de
  entregas: `deliveredKg` e `isCompleted`); no hay DELETE (se desactiva con `isActive`). Cada escritura es **una**
  transacción: el alta toma el número del numerador `CEREAL_SALE_CONTRACT` y escribe contrato + fechas de entrega +
  comprometido en `crop_balances` (campaña + zafra + cultivo) vía `StockBusiness.commitCropWithin`; la edición
  bloquea el contrato (`FOR UPDATE`) y aplica solo la diferencia de kg, moviéndola de resumen si cambian campaña,
  zafra o cultivo (con entregas no se cambian: 409 `CONTRACT_HAS_DELIVERIES`, lo entregado quedó en el resumen
  original). Las fechas que vienen en el PATCH son la lista entera: las que traen `id` se conservan (con lo
  entregado), las nuevas se crean y las que faltan se borran; en total no superan los kg del contrato (400
  `DELIVERY_EXCEEDS_CONTRACT`, también al bajar los kg). La zafra es opcional (el formulario no la pide); si viene,
  de la campaña. `amountValue` (kg / 100 × cotización por quintal) y `valueUsdQuote` (kg × USD por kg) los calcula
  el back; la moneda, si no viene, es la de la cuenta. Sociedad, campaña, destino y terceros se validan contra la
  cuenta; las FK son `RESTRICT` (borrar un destino en uso da 409). Lo entregado no se guarda en el contrato: la
  respuesta trae `deliveredKg`, la suma de los renglones de certificado de sus cartas de porte, y `overDeliveredKg`
  (lo entregado por encima de `kg`: no se bloquea, se informa). Dar de baja (`isActive: false`) libera lo comprometido
  no entregado en la misma transacción y reactivarlo lo vuelve a comprometer; un contrato inactivo no compromete
  (`activationChanges`). Arranca de cero, sin importador.
- **Cartas de porte (KAN-73):** `/transport-documents` (`?documentNumber=`, `?contractId=`) y `PATCH /transport-documents/:id`;
  no hay DELETE. El número es único por cuenta (P2002 → 409). Sociedad,
  salida de campo, contrato de venta y vehículos son FK de la cuenta (`RESTRICT`: borrar un vehículo o una sociedad en uso
  da 409); la categoría es un código de `entity_categories`; los CUIT y datos del formulario de AFIP quedan como texto.
  El neto lo calcula el back (bruto − tara; tara mayor → 400 `INVALID_WEIGHT`). Nace `GENERATED` y el body no trae el
  estado: el certificado de depósito la pasa a `DELIVERED` (`TransportDocumentBusiness.deliverWithin`, en su
  transacción, todas o ninguna; una ya entregada → 409 `TRANSPORT_DOCUMENT_DELIVERED` con `details.documentNumbers`), y
  una entregada ya no se edita (409). La edición y la entrega bloquean las filas (`FOR UPDATE`, la entrega en orden de
  id). Arranca de cero, sin importador.
- **Certificados de depósito (KAN-73):** `/certificate-deposits` (`?coe=`); solo alta y lectura (no hay PATCH ni DELETE:
  el certificado ya entregó el grano). COE único por cuenta (409). Cada renglón es una carta de porte **de la cuenta**,
  por número (decisión del usuario: hay que cargar las cartas antes; si falta alguna, 400 `INVALID_REFERENCE` con
  `details.documentNumbers`), una sola vez por certificado y una sola vez en total (`transportDocumentId` único). El alta
  es **una** transacción: certificado + renglones + cartas a `DELIVERED` (`deliverWithin`) + entregado en
  `crop_balances` (`StockBusiness.deliverCropWithin`; lo comprometido baja solo lo que el contrato de cada carta tenía
  pendiente —kg − ya entregado, con los contratos `FOR UPDATE` después de las cartas—: lo entregado de más, o sin
  contrato, no se come el comprometido de otros contratos) con los kg de
  cada renglón en la campaña + zafra + cultivo **de la salida de campo de su carta** (el formulario no carga el cultivo
  y la campaña del encabezado es opcional). Encabezado (depositario, depositante, tarifas, pesos, servicios) en columnas
  planas, importes en `Decimal`. La respuesta trae `deliveredKg` (suma de los renglones). Arranca de cero, sin importador.
- **Gastos de campaña (KAN-73):** `/campaign-expenses` (`?campaignId=&zafra=`, `?lotId=`), `PATCH` y `DELETE /:id`.
  Un gasto por cuenta + campaña + zafra + lote (P2002 → 409). Campaña, campo, lote (del campo) y cultivo son FK de la
  cuenta (`RESTRICT`: un lote con gasto se archiva, no se borra); zafra opcional y de la campaña. Las líneas van en
  **tablas normalizadas** (decisión del usuario): `campaign_expense_inputs`, `_harvests` (una), `_services`,
  `_machineries` + `_machinery_concepts` y `_additionals`, con `position`; las referencias a actividades, labores,
  sociedades, conceptos, etc. son **texto** (`*Ref` + nombre) porque las actividades siguen en CouchDB hasta KAN-76.
  Cada array que viene en el body reemplaza entero al guardado (`harvest: null` la borra), en la misma transacción
  con el gasto bloqueado (`FOR UPDATE`). El total de cada línea lo calcula el back con las fórmulas de la pantalla
  (insumo = cantidad/ha × ha × valor; servicio = unidades × valor; cosecha = rinde × valor; maquinaria = suma de
  conceptos; sin valor unidad queda el total cargado) y `totalValueAlt` (total / cotización) se calcula en la
  respuesta. Con la campaña `CLOSED` no se crea, edita (ni se mueve desde o hacia ella) ni borra: 409
  `CAMPAIGN_CLOSED`; la respuesta trae `isClosed`. Arranca de cero, sin importador.
- **Ciclos y labores (KAN-76):** módulo `src/activity/` con `/crop-cycles` (`?campaignId=&lotId=&fieldId=`, `PUT|DELETE
  /:id/valuation`, `POST /copy-campaign`, `POST /replicate-lot`) y `/activities` (`?cycleId=&campaignId=&lotId=&fieldId=&status=`).
  Antes era la base CouchDB `fields` (`ciclo:`, `planactividad:` + líneas, `actividad:`, `ejecucion:`). **Una sola fila
  por labor** desde el plan hasta la ejecución (decisión del usuario): estado `PLANNED` (planificación anual, sin reserva)
  → `SCHEDULED` (agenda del lote) → `EXECUTED` (solo lectura, 409 `ACTIVITY_EXECUTED`). El ciclo es campaña + zafra +
  lote (del layout de la campaña, no archivado) + cultivo opcional; los ciclos de un lote en la campaña no se superponen
  (409 `CYCLE_OVERLAPS`, con el lote bloqueado) y un ciclo tiene a lo sumo una cosecha (409 `CYCLE_ALREADY_HAS_HARVEST`,
  con el ciclo bloqueado). Orden de bloqueo: labor → ciclo (el borrado del ciclo bloquea antes sus labores). Las líneas
  (`activity_supplies`/`_services`/`_vehicles`, más `activity_sowing_details` 1:1) se reemplazan enteras cuando vienen y
  el total lo calcula el back (insumo = cantidad total o dosis × ha, × precio; servicio = unidades × precio). La
  valorización del plan va en columnas del ciclo + `crop_cycle_supply_prices` / `_service_prices`. Copiar el plan a
  otra campaña (sin plan, misma cantidad de zafras, por posición) o a otros lotes (escalado por hectáreas: declaradas o
  geométricas) crea labores `PLANNED` sin valorizar. Campaña cerrada: 409 `CAMPAIGN_CLOSED`. Arranca de cero.
  **Agenda del lote (fase 2):** el alta lleva `cycleId` o `cycle` (campaña + lote + zafra + cultivo, uno de los dos: si no,
  400); por claves el back toma el ciclo del lote con esas claves cuyas fechas contienen la labor (si no, el más viejo) o
  crea uno sin fechas, releyendo con el lote bloqueado (`CropCycleBusiness.findOrCreateWithin`). Mandar otro ciclo en el
  PATCH mueve la labor. `status` acepta `PLANNED` / `SCHEDULED` (`EXECUTED` solo por la ejecución). Una labor
  `SCHEDULED` reserva sus insumos **con depósito** con **una** orden de retiro (`Activity.withdrawalOrderId` único, FK
  `SET NULL`; `AUTOMATIC`, "Reserva de stock", una línea por insumo + depósito + ubicación + lote), en la misma transacción
  vía `WithdrawalOrderBusiness.createWithin` / `removeWithin`. La orden se conserva (con su número) mientras pida lo
  mismo (líneas, campaña, zafra, contratista); si cambia, se borra (libera) y se crea otra. Volver a `PLANNED` o borrar la
  labor libera la reserva. Con retiros hechos en la orden, cambiar sus insumos, desprogramar o borrar da 409
  `ACTIVITY_ORDER_STARTED`. Orden de bloqueo: labor → ciclo → orden → stock. `inPlan` marca las labores del plan anual
  (nacieron `PLANNED` o se copiaron de un plan; `?inPlan=true|false`): el plan, sus copias y el lado planificado de Real vs
  Planificado leen solo esas (`activityIds` del ciclo también). Borrar desde la agenda una labor del plan la vuelve a
  `PLANNED` (lo decide el front) en vez de borrarla.
  **Ejecución (fase 3):** `POST /activities/:id/execute`, solo para una labor `SCHEDULED` (ejecutada → 409
  `ACTIVITY_EXECUTED`, planificada → 409 `ACTIVITY_NOT_SCHEDULED`). Es **una** transacción, todo o nada:
  `activity_executions` (1:1, `activityId` único) + `execution_supplies` / `_services` / `_vehicles`; la orden de retiro
  de la labor `COMPLETED` (`WithdrawalOrderBusiness.completeWithin`: libera lo que seguía reservado y lo anota como
  retirado, sin movimiento); un egreso "Labores" por insumo (`sourceType` `ACTIVITY_EXECUTION`, `sourceId` = id de la
  ejecución, lote como origen) de lo que la orden **no** había retirado ya del mismo lugar (insumo + depósito +
  ubicación + lote; `stockAmount` en la línea): los retiros confirmados desde Órdenes de retiro ya sacaron su stock;
  en una cosecha, el ingreso del grano: rinde (Tn/ha) × ha × 1000 kg en la campaña + zafra + cultivo del ciclo y el
  depósito elegido, **sin ubicación** (de ahí lo saca la salida de campo), `sourceType` `HARVEST`; y la labor `EXECUTED`.
  Lo que no viene en el body se toma de la labor programada: la confirmación rápida manda solo `{ date, quick: true }`.
  Cada insumo necesita su depósito (400 `SUPPLY_WITHOUT_DEPOSIT`); la cosecha, cultivo del ciclo, hectáreas, rinde y
  depósito (400 `HARVEST_DATA_REQUIRED`). Sin stock y sin negativo, 409 `INSUFFICIENT_STOCK` y no queda nada. No se
  edita ni se deshace (un error se corrige con un ajuste de stock). La labor trae su `execution` en la respuesta.
  Orden de bloqueo: labor → ciclo → orden → stock.
  **Orden de trabajo impresa (fase 5):** `POST /activities/:id/work-order` le da número una sola vez (`workOrderNumber`,
  `workOrderIssuedAt` en la labor, con la labor bloqueada): el de su orden de retiro o el próximo `WORK_ORDER` de la cuenta;
  las reimpresiones lo conservan. Vale en cualquier estado y con la campaña cerrada (es solo un número de documento).
  **Recorridas y análisis de suelo (fase 4):** módulos `src/field-note/` (`/field-notes`, `?lotId=&fieldId=&campaignId=&from=&to=`) y
  `src/soil-analysis/` (`/soil-analyses`, `?lotId=&fieldId=&campaignId=`); antes `actividad:` con `tipo` `nota` / `analisis_suelo`.
  La recorrida (`field_notes`: lote, campaña opcional, fecha, nombre, próxima visita) tiene sus puntos de inspección en
  `field_note_points` con la ubicación como **PostGIS Point** (`geometry(Point,4326)`, índice GIST): Prisma no la lee ni
  la escribe, así que los puntos se insertan y sus coordenadas se leen con SQL a mano en el repository (ver § PostGIS);
  detalles nombre/valor en `field_note_point_details` y fotos/audios en `field_note_point_files` (`PHOTO`/`AUDIO`). El
  análisis (`soil_analyses`: laboratorio = tercero de la cuenta, referencia, responsable, matrícula, caracterizaciones,
  profundidad) tiene sus variables en `soil_analysis_values` (código + `Decimal`, una vez cada una: 400
  `VALIDATION_ERROR`) y sus archivos en `soil_analysis_files`. Los archivos van **por nombre**: el front los sube antes por
  la API de imágenes (`/general/upload`). Puntos, variables y archivos que vienen en el PATCH reemplazan a los guardados.
  Lote y campaña de la cuenta (`src/common/lot-record/`), campaña cerrada → 409 `CAMPAIGN_CLOSED` (también para editar o
  borrar uno de ella). Un lote con ciclos, recorridas o análisis se archiva, no se borra (`LotRepository.countReferences`).
  `@nestjs/mapped-types` v12 es solo ESM: Node lo carga, Jest no (un spec que importe un DTO con `PartialType` lo mockea).
- **Idempotencia (`Idempotency-Key`, decisión del 03-12-2026):** `src/common/idempotency/`. Header opcional en
  los POST con efecto en stock o con número (movimientos, transferencias, transformaciones, salidas de campo, alta y
  retiro de órdenes de retiro, alta de órdenes de compra y de contratos de venta, ejecución de labores). El controller lo lee con
  `@IdempotencyKey()`, el service arma `idempotencyOf(key, '<MÉTODO> <ruta con ids>', dto)` y el business envuelve
  el cuerpo de su `$transaction` con `runIdempotent(tx, accountId, idem, …)`: reclama la clave con
  `INSERT … ON CONFLICT DO NOTHING` en `idempotency_keys` (única por cuenta + clave) **en la misma transacción** que
  el efecto y guarda la respuesta (Decimal y Date etiquetados). Repetido → respuesta guardada; otra ruta o body →
  409 `IDEMPOTENCY_KEY_REUSED`; sin header, nada cambia. Un POST nuevo con efecto en stock debería sumarse. CORS lo
  permite (`main.ts`).
- **Catálogos de cooperativa (KAN-74, fase 1 de KAN-60):** módulo `src/cooperative-catalog/` con
  `/cooperative-zones` y `/cooperative-categories` (antes `/zones` y `/cooperative-categories` de
  fieldpartner-auth; ojo: `/zones` del back son las zonas **operativas** de la cuenta, otra cosa). Tablas
  `cooperative_zones` y `cooperative_categories` (código + descripción). Un solo service, repository y business
  parametrizados por tipo; los dos controllers heredan las rutas de una base común. Solo cuentas B/C (Cat A → 403
  `ACCOUNT_NOT_COOPERATIVE`), canales `licence_front` y `backoffice`. Leen todos los roles de la cuenta; escriben
  ADMIN y GENERAL_ADMIN (con `?accountId=`). Código alfanumérico de hasta 6, guardado en mayúsculas (`CHECK` en la
  migración), único por cuenta (409 `DUPLICATE_ENTRY` con el código) y **editable**: las asignaciones de licencias
  apuntan por id. Borrar uno en uso da 409 `RECORD_IN_USE`. Arranca de cero, sin importador.
- **Asignación de licencias (KAN-60, spec M103):** módulo `src/licence-assignment/`, `/licence-assignments` (`GET`, `GET
  /:seatNumber`, `POST /:seatNumber`, `PATCH /:seatNumber`, `POST /:seatNumber/release`), canales `licence_front` y
  `backoffice`; leen todos los roles de la cooperativa, escriben ADMIN y GENERAL_ADMIN (`?accountId=`). La cooperativa (B/C)
  tiene `amountLicencesAllowed` lugares en su licencia activa. **Asignar un lugar crea la cuenta Cat A propia del productor**
  (decisión del usuario: los usuarios B/C no entran al front y el back aísla por cuenta) con su licencia (tipo y fechas de
  la cooperativa, `activeUsersAllowed` = `LicenceType.allowedUsersCount`, `amountLicencesAllowed` = hectáreas) y su
  primer ADMIN (Cognito con contraseña temporal, todos los menús; si falla la base se borra de Cognito). Después el
  productor maneja sus usuarios desde el front. La tabla `licence_assignments` (= LicenciaUso) guarda los datos del
  licenciado que carga la cooperativa (contacto y email obligatorios; **no** van a `Company`), zona y categoría (KAN-74,
  de la misma cuenta) y `hectaresAllowed`, que se espeja en `Account.maxHectares` del productor. Código del lugar
  `{tipo}{NNNN}{SSSS}` (`licence-assignment.rules.ts`). Cada escritura bloquea primero la fila de la cooperativa (`FOR
  UPDATE`) y valida ahí V3 (Σ `hectaresAllowed` ≤ `maxHectares` de la cooperativa, 409 `HECTARE_LIMIT_EXCEEDED` con
  `details`) y que el lugar esté libre (409 `SEAT_ALREADY_ASSIGNED`; además, índice único parcial
  `licence_assignments_seat_assigned_key` sobre los `ASSIGNED`). Orden de bloqueo: cooperativa → productor. Editar no
  deja bajar las hectáreas por debajo de lo que el productor tiene en campos activos. Liberar deja la asignación
  `RELEASED` (historia) y la cuenta del productor `INACTIVE` con sus datos; reasignar crea otro productor. Los contadores
  (en uso, hectáreas asignadas, campos y hectáreas del productor) se calculan al leer, no se guardan. `GET
  /accounts/:id` acepta USER (cuenta propia). Arranca de cero, sin importador.
- **Límite de hectáreas de los campos (V5, KAN-60):** Σ hectáreas geodésicas de los campos **activos** (no archivados) de
  una cuenta ≤ `Account.maxHectares` (para un productor, las que le asignó la cooperativa). No se suman lotes: están
  versionados por layout y quedan dentro de su campo. Se valida al crear un campo y al cambiar su contorno, en la
  transacción y con la fila de la cuenta bloqueada (`FieldRepository.lockAccountMaxHectares`, `FOR UPDATE`); orden de
  bloqueo: cuenta → campo (→ lotes). 409 `HECTARE_LIMIT_EXCEEDED` con `details` (`maxHectares`, `usedHectares`,
  `requestedHectares`, `availableHectares`). `maxHectares = 0` es **sin límite** (las cuentas A existentes). La regla
  está en `src/common/hectare-limit.ts` (la usa también la asignación de licencias para V3).
- Si un cambio afecta datos de referencia, actualizar `prisma/seed.sql` (idempotente,
  `ON CONFLICT`).
- Datos de prueba ("fruta") para probar casuísticas del front: `prisma/test-data.sql`, colgados
  de la cuenta que se ponga al principio del script, con id `fruta-...` (idempotente, trae el
  bloque para borrarlos). Nunca en producción ni en `seed.sql`; los casos nuevos se agregan ahí.

### PostGIS (campos y lotes, KAN-65)

- La base necesita la extensión `postgis` (imagen local `postgis/postgis:16-3.5-alpine`; en
  staging/producción `CREATE EXTENSION` lo corre un superusuario / `rds_superuser`).
- `Field.geometry` y `Lot.geometry` son `geometry(MultiPolygon,4326)` declarados como
  `Unsupported(...)`: el cliente de Prisma **no puede leerlos ni escribirlos**, y tampoco
  `create` en esos modelos. Las escrituras y lecturas de geometría van con SQL a mano
  (`$queryRaw` con parámetros, nunca `$queryRawUnsafe` con strings armados) **solo en el
  repository**, normalizando: `ST_Multi(ST_Force2D(...))`, `ST_ForcePolygonCCW` (RFC 7946),
  `ST_ReducePrecision(..., 1e-7)`. Geometría inválida por API → 400 con `ST_IsValidReason`.
- `hectares` es una columna **generada** (`ST_Area(geometry::geography)/10000`, geodésica): no
  se escribe nunca; en el schema figura como `@default(dbgenerated(...))` para que Prisma no
  la vea como desfase. `declaredHectares` es la superficie catastral cargada a mano.
- La migración agrega cosas que `schema.prisma` no expresa: `CHECK` de geometría válida y no
  vacía, y el índice único parcial `lots_fieldId_layoutId_name_active_key`
  (`lower(name)` entre los no archivados). Si una migración generada propone borrarlos, es
  un error: sacarlo a mano (o sumarlo a la lista de `scripts/lib/migration-tools.ts`).
- Las FK hacia `fields` y `lots` desde movimientos de stock (origen del grano), salidas,
  unidades productivas y gastos son `RESTRICT`: con referencias se archiva (`archivedAt`), no
  se borra.
- El SQL espacial común (normalizar, lote dentro del campo, superposiciones, recorte) está en
  `src/common/geo/geometry.repository.ts`; las tolerancias, en `geo.types.ts` (1 % relativo).
- **Escrituras de lotes:** una transacción que bloquea (`FOR UPDATE`) primero el layout y
  después el campo; un cambio de contorno bloquea el campo. Mantener ese orden para no armar
  deadlocks.
- **Layout congelado** (`lockedAt`, o lo usa una campaña cerrada): no se edita en el lugar.
  Desde una campaña abierta (`?campaignId=`) se copia, todas las campañas abiertas que lo
  compartían pasan a la copia y la escritura cae ahí (`LotLayoutBusiness.writableLayout`), con sus ciclos, gastos,
  recorridas y análisis movidos a los lotes copiados (`moveOpenCampaignRecords`; stock y salidas quedan en el original).
  Cerrar una campaña congela su layout (`CampaignBusiness.lockLayoutIfClosed`, en la misma transacción que el cierre)
  y no se puede con labores `PLANNED` o `SCHEDULED` (409 `CAMPAIGN_HAS_PENDING_ACTIVITIES`). Una campaña cerrada no se
  reabre (409 `CAMPAIGN_CLOSED`) y no se le saca una zafra que usen ciclos o contratos de venta (409
  `CAMPAIGN_ZAFRA_IN_USE` con la lista). Estados y transiciones de todo el back, decisiones y contrato para los
  frontends: `docs/estados-y-transiciones.md`.
- **Toda campaña tiene layout** (`Campaign.lotLayoutId` NOT NULL). Al crearla, con
  `lotLayoutId` comparte ese layout ("continuar"); sin él se crea uno vacío con el nombre de la
  campaña, en la misma transacción ("independiente" o primera campaña). Al borrarla se borra
  su layout si queda sin campañas y sin lotes.
- Límite del body JSON: 2 MB (`main.ts`), por las geometrías de hasta 10.000 vértices. Si se
  pasa, el filtro global responde 413 `PAYLOAD_TOO_LARGE` (antes caía como 500).
- **Importación desde CouchDB** (`scripts/import-couchdb-fields.ts`): `field.lotes` → layout
  "Base" (`legacyBranchId = 'legacy'`), cada `lotBranches[id]` → su layout; ids legacy en
  `legacyId`/`legacyUuid`/`legacyName`. El dry-run corre todo en una transacción que se
  revierte (el informe incluye los chequeos de PostGIS). No rechaza datos legacy: repara con
  `ST_MakeValid`, recorta hasta el 1 % y avisa lo demás (lotes fuera del campo o superpuestos).
  **No importa campañas:** el importador de campañas debe poner
  `lotLayoutId` = layout con `legacyBranchId = campaign.lotBranchId ?? 'legacy'`. La cuenta
  de Postgres tiene que tener el mismo id que en CouchDB (o `--account=… --into=…`).

## 4. Tests y verificación

- Toda lógica en `businessLogic/` y toda regla de autorización (roles, scoping) lleva un
  `*.spec.ts`. Cognito siempre mockeado; los tests nunca tocan AWS.
- Despliegue (imagen Docker, variables, migraciones al arrancar): `docs/despliegue.md`. El back responde igual
  en `/api/<ruta>` y en `/<ruta>` (`src/common/http/api-prefix.ts`): ninguna ruta nueva puede empezar con `/api`.
- Antes de dar algo por terminado: `npm run build`, `npm test` y `npm run lint` (0 warnings);
  si hubo cambios de schema, también `npm run db:check-drift`. CI (`npm run lint:check`, sin
  `--fix`) corre lo mismo en cada PR.
- Nada va directo a `main`: rama `feat|fix|chore/kan-<n>-…` → push → PR a `main`, con una
  aprobación y CI en verde (`main` está protegida; `CONTRIBUTING.md` § 2 y § 4).
  Si `start:dev` está corriendo y `build` falla con `ENOTEMPTY` en `dist/`, usar
  `npx tsc --noEmit -p tsconfig.json`.

## 5. Deuda conocida (pendiente de corregir)

Detectada en la revisión del 2026-11-19 (waves 1–3 del backoffice):

- ~~**[ALTA] Catálogos sin `@Roles`.**~~ **Corregido (2026-11-19):** la escritura de los 7
  catálogos exige `GENERAL_ADMIN`; lo cubre `src/auth/catalog-roles.spec.ts`. Todo catálogo
  nuevo se agrega a ese spec.
- ~~**[MEDIA] `npm run lint` no funciona.**~~ **Corregido (2026-11-19):** `.eslintrc.js`
  (base NestJS + `@typescript-eslint/recommended`). Warnings llevados a 0 y `npm run lint` corre
  con `--max-warnings 0`: un warning nuevo rompe el lint. En specs se permite `any` (mocks).
- ~~**[MEDIA] El canal no se valida después del login.**~~ **Corregido en código
  (2026-11-19):** app client por canal + `ChannelGuard` global + `@Channels()`.
  **Pendiente de infraestructura:** crear en el user pool un app client por frontend y cargar
  `AWS_COGNITO_CLIENT_ID_<CANAL>`. Hasta entonces los tokens salen del client compartido, su
  canal es desconocido y `@Channels()` no se aplica (el guard lo avisa en el log).
- ~~**[A decidir] Quién puede entrar al backoffice.**~~ **Decidido y aplicado (2026-11-19):**
  solo `GENERAL_ADMIN` (`CHANNEL_ALLOWED_ROLES` en `channel.enum.ts`, chequeado al loguear).
- ~~**[MEDIA] `users/` no sigue la estructura.**~~ **Corregido (2026-11-19):** queries en
  `users.repository.ts`, alta/edición (Cognito + compensación, scoping por rol) en
  `businessLogic/users.business.ts`; el service quedó como fachada.
- ~~**[ALTA] IDOR en zones, deposits, campaigns e inputs.**~~ **Corregido (2026-11-20, KAN-64):**
  scoping por cuenta desde `req.caller`, `@Roles`, DTOs de respuesta y validación de referencias.
- ~~**[ALTA] `fields` y `field-lots` siguen sin `@Roles` ni scoping.**~~ **Corregido
  (2026-11-24, KAN-65):** se reemplazaron por `fields`, `lot-layouts` y `lots` (PostGIS), con
  `@Roles(...ACCOUNT_DATA_ROLES)` y scoping por cuenta (los lotes, a través de su layout);
  lo cubre `src/lot/fields-lots.scoping.spec.ts`.
- ~~**[BAJA] `accounts.accountReference`:** se sacó del schema en `746d42d` sin migración.~~
  **Corregido (2026-12-03, KAN-80):** migración `20261208100001_drop_account_reference`
  (`DROP COLUMN IF EXISTS`). Una base nueva desde las migraciones ya coincide con el schema; lo
  controla CI.
- ~~**[BAJA] Catálogos devuelven la entidad cruda.**~~ **Corregido (2026-11-19):** los 7
  catálogos usan `<DOMINIO>_SELECT` + `<Model>Dto` (`Prisma.<Model>GetPayload`) en todas las
  queries del repository.
