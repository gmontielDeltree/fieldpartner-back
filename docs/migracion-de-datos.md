# Migración de datos: CouchDB → PostgreSQL

Qué datos de los clientes actuales hay que traer de CouchDB al back nuevo, con qué importador, en
qué orden y con qué riesgos. Las formas reales de los documentos salen del código que los escribe
(`fieldpartner-auth` `origin/master`, `fieldpartner_backoffice` `origin/master`,
`fieldpartner_frontend` `neworigin/master`), no de `src/interfaces/` ni del inventario
`fieldpartner_colecciones.csv`, que están desactualizados en varios puntos.

Estado al 2026-12-03 (rama `feat/importadores-couch`).

## Cómo se corre

Todos los importadores siguen las mismas reglas (`scripts/lib/couchdb-import.ts`):

- `COUCHDB_URL=https://usuario:clave@host/ npm run import:couch-<algo>`; `COUCHDB_DB_SUFFIX=_stg`
  para las bases `*_stg` (en producción los datos están en las `_stg`: ver § Riesgos).
- **Dry-run por defecto**: cada cuenta corre en una transacción que se revierte; el informe es
  exactamente lo que haría `-- --apply`.
- **Una transacción por cuenta**: un error deja esa cuenta sin cambios y sigue con la próxima.
- `-- --account=<accountId de CouchDB>` importa una cuenta; con `--into=<id de PostgreSQL>` la
  carga en otra (por ejemplo una cuenta de prueba local).
- **Idempotentes**: el id de cada fila es un UUID determinístico (`stableId`, v5) del `_id` viejo,
  así que re-ejecutar actualiza en el lugar sin columna de enlace (no hizo falta migración). La
  cuenta conserva el `accountId` de CouchDB como id (lo exige `import:couch-fields`).
- El informe impreso lista lo creado (`+`), actualizado (`~`), salteado (`✗`) y cada caso dudoso (`⚠`).
- Para probar sin CouchDB real: `npm run couch:fake` levanta un CouchDB falso con
  `scripts/fixtures/couchdb.json` y después `COUCHDB_URL=http://x:x@127.0.0.1:5985/ npm run import:couch-…`.

## Orden

```
1. import:couch-menus       sistemas, módulos, menús          (existente)
2. import:couch-accounts    tipos de licencia, cuentas, licencias, usuarios
3. import:couch-fields      campos, layouts y lotes (PostGIS)  (existente)
4. import:couch-campaigns   zonas, campañas + zafras → layout
5. import:couch-catalogs    depósitos, insumos, terceros, labores/servicios, vehículos,
                            costos, orígenes/destinos, sociedades, contratos societarios,
                            unidades productivas
6. import:couch-activities  ciclos, plan anual, labores, ejecuciones
```

Dependencias: cuentas antes que todo; campos antes que campañas (layout) y que unidades
productivas; campañas antes que contratos societarios y labores; catálogos antes que labores
(insumos, depósitos, terceros, servicios, vehículos). `campaigns` crea vacío el layout de una rama
que `fields` todavía no trajo, y `fields` lo completa después: el orden 3↔4 es tolerante, el resto no.

## Matriz

Leyenda: **✔ importador** · **0 arranca de cero** (decisión escrita) · **✗ falta importador** · **— no se migra**.

| # | Colección CouchDB | Tabla(s) PostgreSQL | Estado | Nota |
|---|---|---|---|---|
| 1 | `accounts` | `accounts` | ✔ `import:couch-accounts` | id = `accountId`. Estado `Activa/Inactiva/Suspendida/Cancelada` → enum; desconocido → `PENDING`. Contadores no se copian (nunca se actualizaban). |
| 2 | `licences` (catálogo) | `licence_types` | ✔ `import:couch-accounts` | label C/L/H desde `licenceType`; sistema por nombre. |
| 3 | `licences-use` | `licences` | ✔ (doc propio de la cuenta) / ✗ lugares A097 | Una licencia por cuenta. Los "lugares" del licenciador (A097, `assignedAdminId`) no tienen modelo en el esquema nuevo: se informan. |
| 4 | `licence-users` | `users` | ✔ `import:couch-accounts` | Por `cognitoId` (y email). Nada se crea en Cognito. |
| 5 | `licence-admin-users` | `users` (ADMIN) | ✔ `import:couch-accounts` | Usuarios del license-manager (cuentas B/C). |
| 6 | `users` (front) | — | — no se migra | El código actual no la escribe; la fuente es `licence-users`. |
| 7 | `modules-users` | `user_menu_permissions` | 0 arranca de cero | CLAUDE.md § Auth (KAN-57). El importador da todos los menús solo a ADMIN/GENERAL_ADMIN sin menús (igual que el alta de cuenta). |
| 8 | `system`, `modules`, `menu-modules` | `systems`, `modules`, `menu_modules` | ✔ `import:couch-menus` | existente. |
| 9 | `countries`, `crops`, `categories`, `movements-type`, `supply-type`, `type-devices` | catálogos globales | — no se migra | Están en `prisma/seed.sql` / backoffice. Los importadores los **resuelven por nombre** (los ids son otros). |
| 10 | `zip-code-arg`, `zip-code-pry` | `zip_codes` | ✗ falta | Catálogo de plataforma; carga de una vez (no es dato de cliente). |
| 11 | `zones` | `zones` | ✔ `import:couch-campaigns` | |
| 12 | `campaigns` | `campaigns` (+ `zafras`, `lotLayoutId`) | ✔ `import:couch-campaigns` | Layout = `legacyBranchId = lotBranchId ?? 'legacy'`; cerrada → layout `lockedAt`. |
| 13 | `fields` (`campos_*`) | `fields`, `lot_layouts`, `lots` | ✔ `import:couch-fields` | existente (KAN-65). |
| 14 | `deposits` | `deposits`, `deposit_locations` | ✔ `import:couch-catalogs` | |
| 15 | `supplies` (de la cuenta) | `inputs` | ✔ `import:couch-catalogs` | |
| 16 | `supplies` `isDefault` sin cuenta | `inputs` (accountId null) | ✔ `import:couch-catalogs` | Insumos de plataforma. Sin cuenta y sin `isDefault` → se saltean. |
| 17 | `test-supplies` | — | — no se migra | Base de prueba. A confirmar (pregunta 6). |
| 18 | `social-entities` | `social_entities` | ✔ `import:couch-catalogs` | Categorías → códigos de `entity_categories`. |
| 19 | `labors-services` | `labor_services` | ✔ `import:couch-catalogs` | |
| 20 | `vehicles` | `vehicles` (+ mantenimientos, especificaciones) | ✔ `import:couch-catalogs` | |
| 21 | `type-vehicles` (global) | `vehicle_types` (por cuenta) | ✔ `import:couch-catalogs` | Por cuenta: los nombres que usan sus vehículos (decisión KAN-72: por cuenta). |
| 22 | `costs-expenses` (global, sin `accountId`) | `cost_expenses` (por cuenta) | ✔ `import:couch-catalogs` | Se copia el catálogo entero a **cada** cuenta (pregunta 3). |
| 23 | `origins-destinations` | `origin_destinations` | ✔ `import:couch-catalogs` | |
| 24 | `companies` | `companies` | ✔ `import:couch-catalogs` | |
| 25 | `corporate-contract` + `companies-by-contract` | `corporate_contracts` (+ `_companies`) | ✔ `import:couch-catalogs` | Los del back viejo (`contract-corporate`, `companies-contract`) — el "100 %" automático — no se migran: el front nunca los leyó (pregunta 4). |
| 26 | `productive-units` + `fields-by-product-unit` | `productive_units` (+ `_fields`) | ✔ `import:couch-catalogs` | Campo por `uuid` del campo. |
| 27 | `fields` `ciclo:` | `crop_cycles` (+ precios de valorización) | ✔ `import:couch-activities` | |
| 28 | `fields` `planactividad:` + `planlinsumo:` + `planlabor:` | `activities` PLANNED `inPlan` (+ líneas) | ✔ `import:couch-activities` | Plan ya convertido (`ejecutada` + `ejecucionId`) = la misma fila que su labor. |
| 29 | `fields` `actividad:` (labores) | `activities` (+ líneas, siembra) | ✔ `import:couch-activities` | Estado: § Estados. |
| 30 | `fields` `ejecucion:` | `activity_executions` (+ líneas) | ✔ `import:couch-activities` | Por `actividad_uuid`. No mueven stock. |
| 31 | `fields` `actividad:` tipo `nota` | `field_notes` (+ puntos PostGIS) | ✗ falta | Se cuentan y se avisan. |
| 32 | `fields` `actividad:` tipo `analisis_suelo` | `soil_analyses` (+ valores, archivos) | ✗ falta | Se cuentan y se avisan. |
| 33 | `stock`, `stock-movements`, `crop-stock-control`, `crop-movements`, `crop-deposits` | `stocks`, `stock_movements` | 0 arranca de cero | CLAUDE.md § Stock (KAN-71). Hace falta una **carga de saldos iniciales** por cuenta (pregunta 1). |
| 34 | `numerators` | `numerators` | 0 arranca de cero | CLAUDE.md § Numeradores (KAN-71, decisión del usuario). Riesgo: números repetidos con los documentos viejos (pregunta 2). |
| 35 | `withdrawal-orders`, `deposit-supply-order`, `withdrawals-deposit-supply` | `withdrawal_orders` (+ líneas, retiros) | 0 arranca de cero | CLAUDE.md § Órdenes de retiro. Con stock en cero, una reserva vieja no tiene contra qué reservarse. |
| 36 | `purchase-order`, `detail-purchase-order` | `purchase_orders` (+ líneas) | 0 arranca de cero | CLAUDE.md § Órdenes de compra. |
| 37 | `exit-fields` | `exit_fields` | 0 arranca de cero* | CLAUDE.md § Salidas de campo; cada una exige su egreso de stock. |
| 38 | `contract-sale-cereals`, `contract-delivery-dates` | `contract_sale_cereals` (+ fechas), `crop_balances` | 0 arranca de cero* / ✗ | CLAUDE.md § Contratos de venta: "Arranca de cero, sin importador". Son plata comprometida: **pregunta 5**. |
| 39 | `transport-documents` | `transport_documents` | 0 arranca de cero* / ✗ | Ídem; dependen de salidas y contratos. |
| 40 | `certificate-deposit`, `transport-document-certificate-deposit` | `certificate_deposits` (+ renglones) | 0 arranca de cero* / ✗ | Ídem; dependen de cartas de porte. |
| 41 | `campaing-expenses` (sic, sin sufijo) | `campaign_expenses` (+ 5 tablas de líneas) | 0 arranca de cero* / ✗ | Ídem. Es la valorización por lote que cargó el usuario. |
| 42 | `platform` | — | — no se migra | Configuración del front viejo. |
| 43 | `zonas-cooperat`, `categ-cooperat` (A097) | — | ✗ sin modelo | Catálogos de cooperativa del licenciador: no hay tablas. |

\* CLAUDE.md dice "Arranca de cero, sin importador" en cada módulo de KAN-72/73, pero solo stock,
numeradores y permisos están marcados como **decisión del usuario**. Para contratos, cartas de
porte, certificados y gastos de campaña no queda claro si es una decisión de negocio o el estado
del desarrollo: está en las preguntas para Germán, con tarjeta sugerida.

## Estados al importar

Regla general: cada fila entra en un estado **válido** de la máquina de estados del back y
coherente con sus hijos; lo que no cierra se degrada o se saltea, **siempre con aviso** en el
informe. Las reglas están en funciones puras con su spec.

### Labores (`decideStatus`, `couchdb-activities.mapping.ts`)

| Caso viejo | Entra como | Por qué |
|---|---|---|
| Tiene documento `ejecucion:` (diga lo que diga `estado`) | `EXECUTED` + `activity_executions` con las líneas de esa ejecución | Hasta 2025-11 ejecutar no marcaba la labor `completada`: el documento de ejecución es la prueba. Se avisa si el estado no coincidía. |
| Varias `ejecucion:` de la misma labor | `EXECUTED` con la última completa (por `fecha_ejecucion`) | Antes de 2026-05 ejecutar no era idempotente. Se avisa. |
| Solo una ejecución "confirmar" (sin líneas) | `EXECUTED`, ejecución armada con las líneas de la labor | Botón de confirmación rápida del front viejo. |
| `completada` sin ejecución pero con `detalles.fecha_ejecucion` | `EXECUTED`, ejecución armada con sus líneas | Cerrada "en el lugar" (pantalla de admin vieja). Se avisa. |
| `completada` (o `1` de la era Lit) sin ejecución ni fecha | **`SCHEDULED`** (degradada) | Una `EXECUTED` sin ejecución no es válida, y una `EXECUTED` es de solo lectura: `SCHEDULED` se puede ejecutar o corregir en la app. Se avisa para revisarla. |
| `pendiente`, `en_proceso`, `0`, vacío | `SCHEDULED` sin orden de retiro | El stock arranca de cero: no hay contra qué reservar. El back crea la orden cuando el usuario edita o reprograma la labor (`syncReservation` tolera `withdrawalOrderId` nulo). |
| `planificada` | `PLANNED`, `inPlan` | |
| `planactividad:` sin convertir | `PLANNED`, `inPlan`, con sus `planlinsumo:` / `planlabor:` | |
| `planactividad:` convertida (`ejecutada` + `ejecucionId`) | no es otra fila: su `actividad:` va al ciclo del plan con `inPlan = true` | "Una sola fila por labor" (KAN-76). |
| Estado desconocido | `SCHEDULED` | Se avisa. |
| Tipo `nota` / `analisis_suelo` | no se importa acá | Otro módulo (falta importador). |

Coherencia con los hijos:

- **Ejecuciones sin movimiento de stock**: `stockAmount = 0` y no se crea ningún `stock_movement`
  ni se toca `stocks`. Es coherente con "stock arranca de cero" (el saldo inicial ya refleja lo
  consumido). Una ejecución importada no se puede deshacer ni editar, igual que una nueva.
- **Insumo ejecutado sin depósito** (el back lo exige, `SUPPLY_WITHOUT_DEPOSIT`): la línea queda
  fuera de la ejecución (la línea de la labor se conserva) y se avisa.
- **Cosecha**: rinde t/ha, kg = rinde × ha × 1000 (`harvestKg` del back). Si falta rinde,
  hectáreas o depósito se importa con lo que hay y se avisa (el dato histórico vale más que la regla
  de alta `HARVEST_DATA_REQUIRED`).
- **Una cosecha por ciclo**: una segunda cosecha va a otro ciclo (sin fechas) como haría
  `findOrCreateWithin`.
- **Ciclos que se superponen** (`CYCLE_OVERLAPS`): el segundo entra sin fechas (un ciclo sin las dos
  fechas nunca se superpone) y se avisa.
- **Labor sin ciclo** (agenda sin plan): se busca el ciclo con la regla del back (`pickCycle`:
  campaña + lote + zafra + cultivo que contenga la fecha, si no el más viejo); si no hay, se crea uno
  sin fechas, como `findOrCreateWithin`.
- **Campañas cerradas**: se importan sus labores igual (el importador escribe directo; la API no
  deja tocarlas después, que es lo esperado para historia).

### Otros estados

| Entidad | Regla |
|---|---|
| Cuenta | `Activa/Active/Activo` → `ACTIVE`; `Inactiva` → `INACTIVE`; `Suspendida` → `SUSPENDED`; `Cancelada` → `CANCELLED`; desconocido → `PENDING` (no entra hasta activarla). En re-ejecuciones no se pisa el estado (pudo cambiarse en el backoffice). |
| Licencia | Fechas del `licences-use` de la cuenta (o de la cuenta). Cuenta suspendida → `SUSPENDED`; cuenta no activa → `INACTIVE`; vencida → `EXPIRED`; si no `ACTIVE`. `activeUsersAllowed` se sube a la cantidad de usuarios ya activos (si no, el login nuevo los dejaría afuera) y se avisa. |
| Usuario | `Active` → `ACTIVE`; `Inactive` (email sin confirmar) → `PENDING` (el primer login lo activa y ocupa lugar); `Suspended` / `Cancelled` igual. En re-ejecuciones no se pisa estado ni rol. |
| Campaña | `Active`/vacío → `ACTIVE`; `Inactive` → `INACTIVE`; `closed` → `CLOSED` + layout congelado (`lockedAt`). |
| Contrato societario | `Activo` → `isActive`. Participaciones > 100 % → entra **sin sociedades** y se avisa con los porcentajes viejos. |
| Órdenes de retiro / compra, contratos, cartas de porte, certificados | no se importan (ver matriz). Una orden "Completada" sin movimiento de stock no puede entrar en silencio: por eso no entra. |

## Riesgos de mapeo (y qué hace el importador)

- **Ids viejos**: `_id` aleatorios de CouchDB, `campaign:<uuidv7>`, `contractor:<uuidv7>`,
  `ciclo:<campanaId>:<loteId>:<uuid>`, y 5 formatos de `ejecucion:` en el tiempo. Nunca se parsea
  un `_id` para enlazar (salvo la fecha de una labor sin fecha): las ejecuciones van por
  `actividad_uuid`. Los ids nuevos son `stableId(tipo, cuenta, _id)`.
- **Referencias por nombre**: `campaign.zoneId` es texto libre (zona por `_id` o nombre),
  `deposit.owner`, `vehicle.vehicleType` y el destino de salidas son nombres (se guardan como texto,
  igual que el back). Una campaña con nombre repetido en la cuenta no se resuelve por nombre (se avisa).
- **Campañas guardadas como snapshot**: `actividad.campaña` es el objeto entero; otros documentos
  usan `_id`, `campaignId` o el nombre. Hasta 2026-11-17 editar una campaña ponía `campaignId =
  nombre` (ej. `"2526"`). `CampaignIndex` resuelve por `_id` → `campaignId` → nombre (si es único).
  Las labores no tienen `accountId` en la raíz y los planes traen basura (`"ffdfs"`): la cuenta sale
  de la campaña y, como último recurso, del lote.
- **Lotes por id / uuid / nombre**: `lote_uuid` puede ser el `id` del Feature o `properties.uuid`;
  se busca en el layout de la campaña por `legacyId` y después por `legacyUuid`. Una labor cuyo
  lote no está en el layout de su campaña se saltea con aviso.
- **Unidades**: el rinde (`rinde_obtenido`) está en t/ha (la pantalla ES carga qq/ha y guarda ÷10,
  PT carga sacas y guarda ×60/1000; **EN guarda lo tipeado sin convertir** — riesgo). El rinde
  histórico del ciclo está en **qq/ha** y se copia tal cual (pregunta 7). Unidades de insumo
  traducidas (`Litros`, `Quilograma`, `Bags`) se normalizan al rótulo ES en mayúsculas; las
  desconocidas quedan como estaban.
- **Monedas**: las cuentas guardan ISO (`ARS`, `BRL`…); el enum nuevo no tiene `PYG` ni `UYU`
  (cuenta con moneda no soportada → se saltea con aviso). Las ejecuciones viejas no guardan moneda
  (la cosecha forzaba `ARS`); `monedaAlterId` del ciclo se copia como texto.
- **Números como texto** (`"12,5"`, `"4.500"`) en dosis, taras, rindes: `num()` los lee; nunca se
  toma vacío como 0.
- **Duplicados**: el mismo usuario en varias cuentas (flujo "asociar"): se importa una vez (activo,
  después admin) y se avisa. CUIT, documento, patente, código de costo y código de contrato
  repetidos: los siguientes apuntan al primero (o al creado por la API) y se avisa.
- **Placeholders**: CUIT `"CUIT"` de la sociedad creada con la cuenta → `SIN-CUIT-<id>` (único por
  cuenta, a corregir en la app).
- **Tipos de insumo**: "Fitosanitarios" no tiene código en `input_types` → sin tipo (pregunta 8).
- **Catálogos globales re-creados**: cultivos y categorías de terceros tienen otros ids en
  PostgreSQL; se resuelven por nombre (ES/PT/EN) y lo que no aparece queda vacío con aviso.

## Lo que falta (tarjetas sugeridas)

1. Importador de recorridas y análisis de suelo (`actividad:` `nota` / `analisis_suelo`): puntos
   PostGIS, fotos/audios por nombre.
2. Carga de saldos iniciales de stock por cuenta (si Germán la confirma): un "Ajuste" por fila con
   `sourceType = 'MIGRATION'`, desde el stock de CouchDB a una fecha de corte.
3. Importadores de contratos de venta, cartas de porte, certificados y gastos de campaña, si la
   respuesta a la pregunta 5 es que se migran (incluye `crop_balances` comprometido/entregado).
4. Lugares de licencia A097 y catálogos de cooperativa: falta modelarlos en el esquema.
5. Códigos postales (`zip-code-arg`, `zip-code-pry`) a `zip_codes`.

## Preguntas abiertas para Germán

1. Stock en cero: ¿cada cliente carga su inventario a mano el día del corte, o hacemos una carga
   de saldos iniciales desde CouchDB?
2. Numeradores desde 1: ¿no choca con órdenes, contratos y órdenes de trabajo ya impresos con esos
   números? ¿Arrancamos en el máximo viejo + 1?
3. `costs-expenses` era global: ¿se copia a todas las cuentas (lo que hace hoy el importador) o
   cada cuenta arranca vacía?
4. ¿Queremos el contrato societario "1" al 100 % en las cuentas Cat A migradas, como las nuevas?
5. Contratos de venta, cartas de porte, certificados y gastos de campaña: ¿"arranca de cero" es una
   decisión o falta el importador? Son kilos comprometidos y plata.
6. ¿`test-supplies` tiene insumos que usen los clientes, o es solo de prueba?
7. ¿El rinde histórico del ciclo sigue en qq/ha en el front nuevo?
8. ¿Agregamos un tipo de insumo genérico "Fitosanitario" a `input_types`, o se reclasifican a mano?
9. Cuentas con la categoría guardada como texto largo ("Productores Agropecuarios - Empresas"):
   entran como B. ¿Es correcto o eran A?
10. Usuarios `Inactive` del back viejo entran `PENDING`; si alguno estaba dado de baja a propósito,
    hay que desactivarlo de nuevo. ¿Hay forma de distinguirlos?
11. ¿Las labores `completada` sin ejecución (entran `SCHEDULED`) se revisan con cada cliente?
