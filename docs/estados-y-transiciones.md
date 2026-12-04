# Estados y transiciones del back

Relevamiento del 03-12-2026 sobre `main` (5df606a) más esta rama (`feat/estados-transiciones-back`).
Para cada entidad con estado: qué estados tiene, qué endpoint mueve de uno a otro, qué regla lo permite
o lo bloquea, dónde está en el código y qué test lo cubre. Las rutas de archivo son relativas a `src/`.
Las reglas del front que arregló el commit 91f74ae9 de `fp-kan76` («máquinas de estado», noviembre)
están cruzadas en la última tabla.

Marcas usadas:

- **Inalcanzable**: ningún endpoint escribe ese estado.
- **Sin salida**: el estado no tiene transición de salida y quizás debería.
- **No atómica**: dos escrituras sin transacción.
- **No idempotente**: repetir el mismo pedido (doble click, reintento tras un timeout) repite el efecto.
- «sin test» = la transición no tiene un test que la ejercite.

Lo arreglado en esta rama está marcado **[arreglado]**; lo que se resolvió por decisión (sección «Decisiones
tomadas», al final) está marcado **[decidido]**.

---

## 1. Usuario (`users.state`: `UserState`)

Estados: `PENDING` (creado, nunca entró) · `ACTIVE` (ocupa un lugar de la licencia) · `INACTIVE` (dado de baja) ·
`SUSPENDED` · `CANCELLED`.

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `PENDING` | `POST /users`, `POST /accounts` (primer ADMIN) | Cognito primero; si falla la base se borra el usuario de Cognito | `users/businessLogic/users.business.ts:37`, `account/businessLogic/account.business.ts:18` | `users.service.spec`, `account.business.spec` |
| `PENDING` → `ACTIVE` | `POST /auth/login` | En `fieldpartner_front`: cuenta `ACTIVE`, licencia vigente y con lugar (licencia bloqueada `FOR UPDATE`). En backoffice se activa sin mirar cupo | `auth/businessLogic/auth.business.ts:60-78` | `auth.business.spec` «first login activates…», «no free seat» |
| `PENDING`/`ACTIVE` → `INACTIVE` | `POST /users/:id/deactivate` | Nadie se desactiva a sí mismo (403); ADMIN no desactiva a GENERAL_ADMIN; Cognito primero, compensa si falla la base | `users.business.ts:154` | `users.deactivation.spec` (PENDING → INACTIVE agregado en esta rama) |
| `INACTIVE` → `INACTIVE` | `POST /users/:id/deactivate` | Idempotente | `users.business.ts:167` | `users.deactivation.spec` «idempotent» (nuevo) |
| `INACTIVE` → `PENDING` | `POST /users/:id/reactivate` | Solo desde `INACTIVE`; el próximo login vuelve a pasar el cupo | `users.business.ts:187` | `users.deactivation.spec` |
| `ACTIVE`/`PENDING` → (igual) | `POST /users/:id/reactivate` | No hace nada | `users.business.ts:189` | `users.deactivation.spec` |
| `SUSPENDED`/`CANCELLED` → `PENDING` | `POST /users/:id/reactivate` | 409 `INVALID_USER_STATE` | `users.business.ts:194` | `users.deactivation.spec` |
| `SUSPENDED`/`CANCELLED` → `INACTIVE` | `POST /users/:id/deactivate` | **409 `INVALID_USER_STATE`** con `details.state` **[decidido]** (antes los dejaba `INACTIVE` y se podían reactivar) | `users.business.ts:169` | `users.deactivation.spec` «cannot be deactivated» |
| cualquiera bloqueado → (sin acceso) | cada request | `INACTIVE`/`SUSPENDED`/`CANCELLED` → 401 `USER_INACTIVE` | `auth.business.ts:110` | `auth.business.spec` |

Hallazgos:

- **Inalcanzable a propósito [decidido]:** `SUSPENDED` y `CANCELLED` quedan como estados reservados que hoy nadie
  escribe; el login y el `JwtStrategy` los bloquean y ni `deactivate` ni `reactivate` los sacan de ahí.
- **[decidido]** Se cerró el «lavado»: desactivar un `SUSPENDED` o `CANCELLED` ya no lo deja `INACTIVE`.

## 2. Cuenta (`accounts.status`: `AccountStatus`)

Estados: `PENDING` · `ACTIVE` · `INACTIVE` · `SUSPENDED` · `CANCELLED`.

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `ACTIVE` (o el del body) | `POST /accounts` (GENERAL_ADMIN, backoffice) | `dto.status ?? ACTIVE` | `account.business.ts:90` | `account.business.spec` |
| `PENDING` → `ACTIVE` \| `CANCELLED` | `PATCH /accounts/:id` (GENERAL_ADMIN, backoffice) | Tabla `ACCOUNT_TRANSITIONS`; fila bloqueada `FOR UPDATE` **[decidido]** | `account/businessLogic/account.business.ts:220`, `account-state.rules.ts` | `account-state.business.spec` |
| `ACTIVE` → `INACTIVE` \| `SUSPENDED` \| `CANCELLED` | ídem | ídem | ídem | ídem |
| `INACTIVE` → `ACTIVE` \| `CANCELLED` | ídem | ídem | ídem | ídem |
| `SUSPENDED` → `ACTIVE` \| `CANCELLED` | ídem | ídem | ídem | ídem |
| `CANCELLED` → (nada) | ídem | Terminal | ídem | ídem |
| X → X | ídem | Sin cambio, permitido (los demás campos sí se escriben) | ídem | ídem |
| cualquier otra (p. ej. → `PENDING`) | ídem | 409 `INVALID_ACCOUNT_STATE_TRANSITION`, `details { from, to, allowed }` | ídem | ídem |
| no `ACTIVE` → (sin acceso) | login / cada request | Solo `ACTIVE` entra; el resto 403 en el login y 401 en el request siguiente | `auth.business.ts:44,117` | `auth.business.spec` (los 4 estados, nuevo) |

Hallazgos:

- El schema pone `PENDING` por defecto pero el alta pone `ACTIVE`: `PENDING` solo aparece si el backoffice lo manda.
- **[decidido]** Las transiciones siguen la tabla de arriba. Siguen sin tener efecto más allá del login (no se
  deshabilita en Cognito ni se liberan lugares): alcanza con el 401 en el request siguiente.

## 3. Licencia (`licences.status`: `LicenceStatus` + `startDate`/`endDate`)

Estados guardados: `ACTIVE` · `INACTIVE` · `EXPIRED` · `SUSPENDED`. Estado efectivo: «vigente» si `ACTIVE` y hoy
entre `startDate` y `endDate` (el día final cuenta entero).

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `ACTIVE` | `POST /accounts` | Siempre `ACTIVE` | `account.business.ts:102,133` | `account.business.spec` |
| vigente → vencida | (el tiempo) | Se calcula en el login, no se escribe | `auth.business.ts:148` | `auth.business.spec` |
| vencida → vigente (renovar / extender) | `PATCH /accounts/:id/licence` `endDate` | `endDate` posterior a hoy (el día cuenta entero) y no anterior a `startDate`; si no, 400 `LICENCE_END_DATE_INVALID` **[decidido]** | `account.business.ts:237`, `account-state.rules.ts` | `account-state.business.spec` |
| `ACTIVE` ↔ `SUSPENDED`, `ACTIVE` ↔ `INACTIVE` | `PATCH /accounts/:id/licence` `status` | Tabla `LICENCE_TRANSITIONS`; `SUSPENDED` ↔ `INACTIVE` da 409 `INVALID_LICENCE_STATE_TRANSITION`; el mismo estado no cambia nada; `EXPIRED` no se acepta en el body **[decidido]** | ídem | ídem |
| lugares | `PATCH /accounts/:id/licence` `activeUsersAllowed` | No menos que los usuarios `ACTIVE`: 409 `LICENCE_SEATS_IN_USE` `{ inUse, requested }`; licencia bloqueada con el mismo `FOR UPDATE` del login | ídem | ídem |

Hallazgos:

- **[decidido]** La licencia se edita desde el backoffice (`PATCH /accounts/:id/licence`). `SUSPENDED` e `INACTIVE`
  ya se alcanzan; `EXPIRED` sigue sin guardarse (es calculado por fecha). Una licencia vencida se renueva con un
  `endDate` nuevo y vuelve a estar operativa.
- El login sigue dando el mismo código (`LICENCE_EXPIRED`) para suspendida y vencida, con mensajes distintos: no
  distinguía códigos antes y no se agregó uno.

## 4. Campaña (`campaigns.state`: `CampaignState`)

Estados: `ACTIVE` · `INACTIVE` (se comporta como activa) · `CLOSED` (solo lectura para plan, labores, gastos,
recorridas y análisis; congela el layout).

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → cualquiera | `POST /campaigns` | Crea o comparte layout; si nace `CLOSED` congela el layout **en la misma transacción** **[arreglado]** | `campaign/businessLogic/campaign.business.ts:27-37` | `campaign.service.spec` «born CLOSED» (nuevo) |
| `ACTIVE`/`INACTIVE` → `CLOSED` | `PATCH /campaigns/:id` | **409 `CAMPAIGN_HAS_PENDING_ACTIVITIES`** si tiene labores `PLANNED` o `SCHEDULED` (con la cantidad de cada una) **[arreglado]**; campaña bloqueada `FOR UPDATE`; congela el layout en la misma transacción **[arreglado]** | `campaign.business.ts:45-70` | `campaign.service.spec` (4 tests nuevos) |
| `ACTIVE` ↔ `INACTIVE` | `PATCH /campaigns/:id` | Libre | `campaign.business.ts:45` | `campaign.service.spec` |
| `CLOSED` → `ACTIVE`/`INACTIVE` | `PATCH /campaigns/:id` | **409 `CAMPAIGN_CLOSED`**: una campaña cerrada no se reabre **[decidido]** | `campaign.business.ts:45-56` | `campaign.service.spec` «not reopened» |
| zafras (sacar una) | `PATCH /campaigns/:id` `zafras` | Si la usan ciclos o contratos de venta: 409 `CAMPAIGN_ZAFRA_IN_USE`, `details { zafras, cropCycles, saleContracts }` **[decidido]**; agregar o repetir la misma lista no valida nada | `campaign.business.ts:64,75` | `campaign.service.spec` |
| `CLOSED` → `CLOSED` (cambia layout) | `PATCH /campaigns/:id` | 409 `LOT_LAYOUT_LOCKED` | `campaign.business.ts:113` | `campaign.service.spec` |
| cualquiera → borrada | `DELETE /campaigns/:id` | Con referencias (ciclos, stock, órdenes…) la FK `RESTRICT` lo impide | `campaign.business.ts:75` | `campaign.service.spec` |

Hallazgos:

- **Arreglado:** el cierre no miraba las labores. Una labor `SCHEDULED` de una campaña cerrada quedaba con su stock
  reservado para siempre: ejecutarla, borrarla o desprogramarla pasa por `openCycle` y da 409 `CAMPAIGN_CLOSED`
  (`activity.business.ts:307`). El front ya lo impedía; ahora lo impide el back.
- **Arreglado (no atómica):** cambiar el estado y congelar el layout eran dos escrituras sueltas en el service.
- Carrera que queda: el cierre bloquea la fila de la campaña, pero el alta de una labor no la bloquea (bloquea el
  ciclo). Una labor creada en el mismo instante que el cierre podría quedar en la campaña cerrada. Ventana muy chica.
- **[decidido]** Sacar una zafra en uso por ciclos o contratos da 409. Filas de stock y salidas de campo conservan
  su zafra como historia y no bloquean.

## 5. Layout de lotes (`lot_layouts.lockedAt`, `promotedAt`)

Estados: abierto · congelado (`lockedAt`, o lo usa una campaña cerrada) · promovido (`promotedAt`).

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| abierto → congelado | cerrar campaña | `lockLayoutIfClosed` | `campaign.business.ts:131` | `campaign.service.spec` |
| congelado → copia abierta | `PATCH/POST/DELETE /lots…?campaignId=` | Solo desde una campaña abierta que lo usa; copia los lotes no archivados, mueve las campañas abiertas a la copia y **mueve a los lotes copiados sus ciclos, gastos, recorridas y análisis** **[arreglado]** | `lot-layout/businessLogic/lot-layout.business.ts:51-88`, `lot-layout.repository.ts` `moveOpenCampaignRecords` | `lot-layout.business.spec` (nuevo) + prueba contra la base local |
| abierto → promovido | `POST /lot-layouts/:id/promote` | Una escritura | `lot-layout/lot-layout.service.ts:39` | sin test (CRUD plano) |
| libre → borrado | `DELETE /lot-layouts/:id` | Sin campañas ni lotes referenciados | `lot-layout.business.ts:91` | `lot-layout.business.spec` |

Hallazgos:

- **Arreglado:** al copiar un layout congelado, las campañas abiertas pasaban a la copia pero sus ciclos, gastos,
  recorridas y análisis seguían apuntando a los lotes del original. El plan quedaba en lotes que ya no son del
  layout de la campaña (el ciclo se valida contra ese layout), la vista por lote no lo encontraba y la agenda podía
  crear un segundo ciclo para el mismo lote físico. Caso común: «continuar» una campaña, cerrar la anterior y
  después editar un lote. Movimientos de stock y salidas de campo quedan en el lote original (son historia).
  Verificado contra `fp_estados` con un script que corre `writableLayout` real dentro de una transacción revertida:
  el ciclo y el gasto de la campaña abierta pasan al lote copiado; los de la cerrada quedan.
- **Sin salida:** congelado y promovido son de una vía. Si se reabre una campaña (sección 4) su layout sigue
  congelado y la próxima edición lo copia.

## 6. Campo y lote (`archivedAt`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| activo → archivado | `DELETE /fields/:id`, `DELETE /lots/:id` | Con referencias se archiva; sin ellas se borra | `field/businessLogic/field.business.ts:68`, `lot/businessLogic/lot.business.ts:69` | `field.business.spec`, `lot.business.spec` |
| archivado → (editar) | `PATCH` | 409 `RECORD_ARCHIVED` | `lot.business.ts:160` | `lot.business.spec` |

**Sin salida:** no hay desarchivar (pregunta 1).

## 7. Ciclo de cultivo (`crop_cycles`: existe · valorizado `isValued`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → existe | `POST /crop-cycles`, agenda (`cycle` por claves) | Lote del layout de la campaña, no archivado; sin superposición con el lote bloqueado (409 `CYCLE_OVERLAPS`); campaña abierta | `activity/businessLogic/crop-cycle.business.ts:56,243` | `crop-cycle.business.spec` |
| existe → existe | `PATCH /crop-cycles/:id` | Igual | `crop-cycle.business.ts:75` | `crop-cycle.business.spec` |
| existe → borrado | `DELETE /crop-cycles/:id` | Solo con labores `PLANNED` (se borran con él); si no, 409 `CYCLE_HAS_ACTIVITIES` | `crop-cycle.business.ts:97` | `crop-cycle.business.spec` |
| sin valorizar ↔ valorizado | `PUT` / `DELETE /crop-cycles/:id/valuation` | Campaña abierta; borrar la valorización deja el ciclo | `crop-cycle.business.ts:108,147` | `crop-cycle.business.spec` (cerrada y otra cuenta, nuevo) |
| — → copias | `POST /crop-cycles/copy-campaign`, `/replicate-lot` | Copias `PLANNED` y sin valorizar; copiar a una campaña con plan da 409 `CAMPAIGN_HAS_PLAN` | `crop-cycle.business.ts:172,200` | `crop-cycle.business.spec` |

Hallazgo — **no idempotente:** `replicate-lot` repetido sobre ciclos **sin fechas** crea ciclos y labores duplicados
(la superposición solo se controla con fechas). `copy-campaign` sí es idempotente. Lo mismo con dos altas de un
ciclo sin fechas en el mismo lote. Pregunta 2.

## 8. Labor (`activities.status`: `ActivityStatus`, `inPlan`, `workOrderNumber`)

Estados: `PLANNED` (plan anual, sin reserva) · `SCHEDULED` (agenda; reserva sus insumos con una orden de retiro
`AUTOMATIC`) · `EXECUTED` (solo lectura). Marcas: `inPlan` (nació en el plan), orden de trabajo numerada.

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `PLANNED` | `POST /activities` (sin `status`), copias del plan | `inPlan = true`; sin reserva; una cosecha por ciclo (409) | `activity/businessLogic/activity.business.ts:85` | `activity.business.spec` |
| — → `SCHEDULED` | `POST /activities` con `status` | Crea la orden y reserva en la misma transacción | `activity.business.ts:85,320` | `activity.business.spec` |
| `PLANNED` → `SCHEDULED` | `PATCH /activities/:id` | Crea la orden; `inPlan` se conserva | `activity.business.ts:103,320` | `activity.business.spec` (nuevo) |
| `SCHEDULED` → `SCHEDULED` | `PATCH` (mismos insumos) | La orden se conserva con su número; repetir no reserva otra vez | `activity.business.ts:327` | `activity.business.spec` (nuevo) |
| `SCHEDULED` → `SCHEDULED` (otros insumos) | `PATCH` | Borra la orden (libera) y crea otra; con retiros 409 `ACTIVITY_ORDER_STARTED` | `activity.business.ts:329-345` | `activity.business.spec` |
| `SCHEDULED` → `PLANNED` (desagendar) | `PATCH` `status: PLANNED` | Libera la reserva; con retiros 409 | `activity.business.ts:333` | `activity.business.spec` |
| `SCHEDULED` → `EXECUTED` | `POST /activities/:id/execute` (asistente o `quick: true`) | Labor bloqueada; una transacción: ejecución, orden `COMPLETED`, egreso «Labores» de lo no retirado, ingreso de grano si es cosecha. Sin stock y sin negativo, 409 y nada | `activity.business.ts:170-291` | `activity-execute.business.spec` |
| `EXECUTED` → `EXECUTED` | repetir `execute` | 409 `ACTIVITY_EXECUTED`, sin segundo egreso (idempotente en el efecto) | `execution.rules.ts:24` | `activity-execute.business.spec` «executing twice» (nuevo) |
| `EXECUTED` → `EXECUTED` con la misma `Idempotency-Key` | repetir `execute` (asistente o rápida) | Devuelve la respuesta de la primera ejecución en lugar del 409 **[decidido]** | `activity.business.ts` `execute` + `common/idempotency` | `activity-execute.business.spec` «Idempotency-Key» |
| `PLANNED` → `EXECUTED` | `execute` | 409 `ACTIVITY_NOT_SCHEDULED` | `execution.rules.ts:28` | `activity-execute.business.spec` |
| — → `EXECUTED` por body | `POST`/`PATCH` | El DTO solo acepta `PLANNED`/`SCHEDULED` (400) | `activity/dto/activity-input.dto.ts:82,99` | `activity-input.dto.spec` (nuevo) |
| `PLANNED`/`SCHEDULED` → borrada | `DELETE /activities/:id` | Libera la orden; con retiros 409; `EXECUTED` 409 | `activity.business.ts:141` | `activity.business.spec` (PLANNED sin orden, nuevo) |
| cualquiera, campaña cerrada | `PATCH`/`DELETE`/`execute` | 409 `CAMPAIGN_CLOSED` | `activity.business.ts:307` | `activity.business.spec` (nuevo), `activity-execute.business.spec` |
| sin número → con número | `POST /activities/:id/work-order` | Una vez; el de su orden de retiro o el próximo `WORK_ORDER`; reimprimir lo conserva | `activity.business.ts:72` | `activity-work-order.business.spec` |

Hallazgos:

- La orden de trabajo usa el número de la orden de retiro (numerador `CLIENT`) si la labor tiene una, o el numerador
  `WORK_ORDER` si no: dos labores pueden imprimir el mismo número. Es el punto abierto del informe de noviembre;
  sigue igual (pregunta 3).
- `EXECUTED` no tiene salida: no se edita ni se deshace (decisión documentada: se corrige con un ajuste de stock).

## 9. Orden de retiro (`withdrawal_orders.state`: `WithdrawalState`)

Estados: `PENDING` · `PARTIAL` · `COMPLETED`. Regla: `COMPLETED` si y solo si todas las líneas están retiradas; lo
reservado es la suma de lo pendiente.

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `PENDING` (o `COMPLETED` si nace retirada) | `POST /withdrawal-orders`, labor `SCHEDULED` | Número `CLIENT` + líneas + reserva de lo pendiente, una transacción | `withdrawal-order/businessLogic/withdrawal-order.business.ts:59` | `withdrawal-order.business.spec` |
| `PENDING` → `PARTIAL` → `COMPLETED` | `POST /withdrawal-orders/:id/withdrawals` | Orden bloqueada; cada línea a lo sumo lo pendiente (409); egreso «Orden de Retiro» que libera la reserva; sin stock 409 y nada | `withdrawal-order.business.ts:109` | `withdrawal-order.business.spec` (secuencia completa, nuevo) |
| `PARTIAL`/`PENDING` → (igual) con `skipStock` | ídem, `skipStock: true` | Sin movimiento; **ahora libera la reserva de lo retirado** **[arreglado]** | `withdrawal-order.business.ts:126` | `withdrawal-order.business.spec` (2 nuevos) |
| `COMPLETED` → (retiro) | ídem | 409 `WITHDRAWAL_ORDER_COMPLETED`, sin egreso | `withdrawal-order.business.ts:113` | `withdrawal-order.business.spec` |
| `PENDING`/`PARTIAL` → `COMPLETED` | ejecución de su labor | Libera lo pendiente sin movimiento (lo saca el egreso «Labores») | `withdrawal-order.business.ts:205` | `withdrawal-order.business.spec` |
| cualquiera → borrada | `DELETE /withdrawal-orders/:id`, borrar/desagendar su labor | Libera lo pendiente; los movimientos quedan | `withdrawal-order.business.ts:184` | `withdrawal-order.business.spec` |

Hallazgos:

- **Arreglado:** con `skipStock` la línea quedaba retirada pero el stock seguía reservado, sin línea pendiente que lo
  liberara nunca. El front actual ya no manda `skipStock` (la ejecución de la labor completa su orden en el back),
  así que el flag quedó como un camino para dejar órdenes «retiradas» sin mover stock (pregunta 4).
- `DELETE /withdrawal-orders/:id` acepta la orden `AUTOMATIC` de una labor `SCHEDULED`: la labor queda programada
  sin reserva (la FK pasa a `NULL`) hasta la próxima edición. El front de hoy no expone ese borrado (pregunta 5).
- **[decidido] Idempotencia:** el alta (`POST /withdrawal-orders`) y el retiro (`POST /withdrawal-orders/:id/withdrawals`)
  aceptan `Idempotency-Key`: con la misma clave el reintento devuelve la respuesta guardada y no toma otro número ni
  retira de nuevo. Sin clave, repetir un retiro de una orden `PARTIAL` vuelve a retirar si queda pendiente (nunca más
  que lo pedido), como antes.

## 10. Stock (`stocks`, `stock_movements`, `crop_balances`)

No tiene enum: el estado es `currentStock` / `reservedStock` por fila, más lo comprometido y entregado por campaña +
zafra + cultivo. Los movimientos son inmutables (no hay `PATCH` ni `DELETE`).

| Operación | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| ingreso / egreso | `POST /stock-movements` | Filas bloqueadas en orden fijo; egreso bajo cero solo si el depósito `isNegative` (409) | `stock/businessLogic/stock.business.ts:86` | `stock.business.spec` |
| transferencia | `POST /stock-movements/transfer` | Dos patas, un `groupId`, todo o nada | `stock.business.ts:104` | `stock.business.spec` |
| transformación | `POST /stock-movements/transformation` | Todo o nada | `stock.business.ts:125` | `stock.business.spec` |
| reservar / liberar | `POST /stocks/reservations` | Nunca bajo cero; sin movimiento | `stock.business.ts:139` | `stock.business.spec` |
| comprometido / entregado | contrato / certificado (sin ruta propia) | Nunca bajo cero | `stock.business.ts:183,192` | `stock.business.spec` |

Hallazgos:

- **[decidido] Idempotencia:** movimientos (ingreso, egreso, cosecha manual), transferencias y transformaciones
  aceptan `Idempotency-Key`; con la misma clave el reintento no descuenta dos veces. Sin la clave todo sigue igual.
  `POST /stocks/reservations` no la lleva (el front no lo usa; ver pregunta 4).
- `POST /stocks/reservations` y `releaseReserved` en `POST /stock-movements` mueven la reserva **sin dueño**: rompen
  la regla «lo reservado es la suma de lo pendiente de las órdenes». El front actual no llama a
  `/stocks/reservations`, pero sí manda `releaseReserved` en el egreso manual de tipo «Labores»: si se usa con una
  labor programada, libera la reserva de su orden y después la ejecución vuelve a descontar (doble egreso) y libera
  reserva de otra orden de la misma fila (pregunta 4).
- Un egreso controla `currentStock`, no `currentStock − reservedStock`: se puede sacar stock reservado para una
  labor. Es una decisión (la reserva es informativa) que conviene confirmar (pregunta 4).

## 11. Salida de campo (`exit_fields`)

Sin estado: nace y no cambia (no hay `PATCH` ni `DELETE`). El alta es una transacción con su egreso
(`exit-field/businessLogic/exit-field.business.ts:44`, `exit-field.business.spec`).
**[decidido]** Acepta `Idempotency-Key`: con la misma clave el reintento devuelve la salida ya creada y no saca el grano
otra vez. Sin la clave, un reintento crea otra salida, como antes.

## 12. Contrato de venta de cereal (`contract_sale_cereals.isActive` + fechas de entrega `isCompleted`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → activo | `POST /contract-sale-cereals` | Número `CEREAL_SALE_CONTRACT` + fechas + comprometido, una transacción; si nace con `isActive: false` no compromete nada | `contract-sale-cereal/businessLogic/contract-sale-cereal.business.ts:76,115` | `contract-sale-cereal.business.spec` |
| activo → activo (editar) | `PATCH /contract-sale-cereals/:id` | Contrato bloqueado; solo la diferencia de kg; fechas ≤ kg del contrato (400) | `contract-sale-cereal.business.ts:123` | `contract-sale-cereal.business.spec` |
| activo → inactivo (dar de baja) | `PATCH` `isActive: false` | Libera lo comprometido **no entregado** (kg − entregado, ≥ 0) en la misma transacción; lo entregado no se toca **[decidido]** | `contract-sale-cereal.business.ts:182`, `contract-sale-cereal.rules.ts:132` `activationChanges` | `contract-sale-cereal.business.spec`, `.rules.spec` |
| inactivo → activo | `PATCH` `isActive: true` | Vuelve a comprometer kg − entregado | ídem | ídem |
| inactivo → inactivo | `PATCH` | No compromete nada (tampoco al editar kg) | ídem | ídem |
| fecha pendiente ↔ completada | `PATCH /contract-sale-cereals/:id/delivery-dates/:dateId` | Libre; una escritura | `contract-sale-cereal/contract-sale-cereal.service.ts:51` | `contract-sale-cereal.service.spec` |

Hallazgos: **[decidido]** dar de baja libera lo no entregado. Entregar más kilos que los contratados **no se bloquea**
(en granos hay tolerancias): la respuesta trae `overDeliveredKg` (entregado − kg, ≥ 0) para que el front lo muestre;
si hay que bloquearlo es la pregunta 6. Con `Idempotency-Key` el alta repetida devuelve el mismo contrato y
compromete una sola vez **[decidido]**; sin la clave, repetirla crea otro contrato, como antes.

## 13. Carta de porte (`transport_documents.status`: `TransportDocumentStatus`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `GENERATED` | `POST /transport-documents` | El body no trae estado; número único por cuenta (409) | `transport-document/businessLogic/transport-document.business.ts:99` | `transport-document.business.spec` |
| `GENERATED` → `GENERATED` | `PATCH /transport-documents/:id` | Fila bloqueada | `transport-document.business.ts:122` | `transport-document.business.spec` |
| `GENERATED` → `DELIVERED` | `POST /certificate-deposits` | Todas o ninguna, en orden de id; ya entregada 409 | `transport-document.business.ts:142` | `transport-document.business.spec`, `certificate-deposit.business.spec` |
| `DELIVERED` → (editar) | `PATCH` | 409 `TRANSPORT_DOCUMENT_DELIVERED` | `transport-document.business.ts:127` | `transport-document.business.spec` |

**Inalcanzable:** `ISSUED` (igual que en el front viejo, que lo leía y nadie lo escribía). `DELIVERED` no tiene
salida porque el certificado no se borra (pregunta 7).

## 14. Certificado de depósito (`certificate_deposits`)

Sin estado: nace y no cambia. Una transacción: certificado + renglones + cartas `DELIVERED` + entregado en
`crop_balances` (`certificate-deposit/businessLogic/certificate-deposit.business.ts:61`). Idempotente en la práctica:
COE único por cuenta y cada carta una sola vez (`transportDocumentId` único) → el reintento da 409
(`certificate-deposit.business.spec` «already certified»).

## 15. Gasto de campaña, recorrida, análisis de suelo

Sin estado propio; dependen del estado de la campaña. Con la campaña `CLOSED`: alta, edición (también moverlo desde
o hacia una cerrada) y borrado dan 409 `CAMPAIGN_CLOSED`
(`campaign-expense/businessLogic/campaign-expense.business.ts:112,144,149,186`,
`field-note/businessLogic/field-note.business.ts:51,77`, `soil-analysis/businessLogic/soil-analysis.business.ts:59,82`).
Cubierto por `campaign-expense.business.spec`, `field-note.business.spec`, `soil-analysis.business.spec`. Gasto
único por campaña + zafra + lote (P2002 → 409).

## 16. Sin máquina de estados

- **Orden de compra:** documento sin estado, sin efecto en stock. El alta repetida crea otra con otro número.
- **Contrato societario:** `isActive` libre, sin efecto en otras pantallas (igual que en el front viejo).
- **Depósito** (`status` texto) y dispositivos (`DeviceStatus`, `DeviceAvailability`): columnas sin endpoint que las
  use como estado.

---

## Reglas del front de noviembre y su estado en el back

| Regla que arregló el front (91f74ae9) | En el back | Evidencia |
|---|---|---|
| Ejecutar una labor no descuenta dos veces (candado por labor) | Labor `FOR UPDATE` + 409 `ACTIVITY_EXECUTED`; `activityId` único en ejecuciones | `activity-execute.business.spec` «executing twice» |
| La confirmación rápida confirma todas las órdenes; si una falla, nada queda ejecutado | Una orden por labor, todo en una transacción | `activity-execute.business.spec` |
| Borrar una labor ejecutada se rechaza | 409 `ACTIVITY_EXECUTED` | `activity.business.spec` |
| Borrar/editar una labor pendiente libera o rehace su orden; con retiros no se toca | `syncReservation`, 409 `ACTIVITY_ORDER_STARTED` | `activity.business.spec` |
| Una cosecha por siembra/ciclo | 409 `CYCLE_ALREADY_HAS_HARVEST` | `activity.business.spec` |
| Número de orden único; retiro con tope; completada solo con todas las líneas; completada no acepta retiros | Numerador atómico, `planWithdrawal`, `stateOf`, 409 | `withdrawal-order.*.spec`, `numerator.service.spec` |
| Imprimir la orden de labor no crea otra orden ni reserva de nuevo | `work-order` solo numera | `activity-work-order.business.spec` |
| Datos de otra cuenta | Scoping por cuenta, 404 | `*.scoping.spec`, specs de servicio |
| **No se cierra una campaña con labores planificadas o pendientes** | **Faltaba. [arreglado]** | `campaign.service.spec` |
| No hay reapertura de campaña | 409 `CAMPAIGN_CLOSED` **[decidido]** | `campaign.service.spec` |
| Campaña cerrada = solo lectura (plan, valorización, gastos) | Sí: ciclos, labores, valorización, gastos, recorridas, análisis | specs de cada módulo |
| Borrar una zafra del plan borra sus actividades; no si alguna ya es labor | `assertCycleDeletable` | `crop-cycle.business.spec` |
| «Borrar valorización» borra solo precios | `clearValuation` | `crop-cycle.business.spec` |
| Copias nacen pendientes y sin valorizar | Sí | `crop-cycle.business.spec` |
| Doble click en crear zafra / replicar / copiar plan no duplica | Copiar: sí (409). **Replicar y crear ciclos sin fechas: duplica** | pregunta 2 |
| Salida de campo descuenta una sola vez | Una transacción; con `Idempotency-Key` el reintento no duplica **[decidido]** | `exit-field.business.spec` |
| Una sola fila de stock por clave | Índice único `NULLS NOT DISTINCT` + `ON CONFLICT` | `stock.business.spec` |
| Contrato: número único y edición real con diferencia de kg | Sí | `contract-sale-cereal.business.spec` |
| Lo entregado no supera lo contratado (en el front era solo un texto) | No se bloquea; la respuesta informa `overDeliveredKg` **[decidido]** | pregunta 6 |
| Carta entregada bloqueada; una carta en un solo certificado; certificado entero o nada | Sí | `transport-document.*.spec`, `certificate-deposit.business.spec` |
| Gasto único por lote; campaña cerrada sin gastos | Sí | `campaign-expense.business.spec` |
| Orden de trabajo con una sola secuencia (abierto en noviembre) | Sigue abierto | pregunta 3 |

---

## Decisiones tomadas

Tomadas el 03-12-2026 por pedido del usuario, para no dejar a Germán preguntas con una respuesta razonable. Cada una
dice por qué y cómo volver atrás si no está de acuerdo; todas tienen tests (permitido, prohibido y repetido).

1. **La licencia se edita desde el backoffice.** `PATCH /accounts/:id/licence` (GENERAL_ADMIN, canal backoffice):
   renovar o extender (`endDate` posterior a hoy), lugares (no menos que los usuarios `ACTIVE`) y estado guardado
   `ACTIVE` ↔ `SUSPENDED`, `ACTIVE` ↔ `INACTIVE`. `EXPIRED` sigue calculado por fecha. *Por qué:* sin esto una
   licencia vencida dejaba a la cuenta afuera hasta tocar la base. *Revertir:* sacar la ruta de
   `account.controller.ts` (`updateLicence`) o achicar `LICENCE_TRANSITIONS` en `account-state.rules.ts`.
2. **Usuarios `SUSPENDED`/`CANCELLED`: reservados, sin «lavado».** No se agregaron funciones para ponerlos;
   `deactivate` sobre ellos da 409 `INVALID_USER_STATE`. *Por qué:* desactivarlos los dejaba `INACTIVE` y se podían
   reactivar. *Revertir:* borrar el `if` de `UsersBusiness.executeDeactivate` (`users.business.ts:169`).
3. **Estado de la cuenta con tabla de transiciones.** `PENDING` → `ACTIVE`/`CANCELLED`; `ACTIVE` →
   `INACTIVE`/`SUSPENDED`/`CANCELLED`; `INACTIVE` → `ACTIVE`/`CANCELLED`; `SUSPENDED` → `ACTIVE`/`CANCELLED`;
   `CANCELLED` terminal; nadie vuelve a `PENDING`; el mismo estado no cambia nada. Lo demás: 409
   `INVALID_ACCOUNT_STATE_TRANSITION`. *Por qué:* el `PATCH` aceptaba cualquier cosa (también resucitar una cuenta
   cancelada). *Revertir:* editar `ACCOUNT_TRANSITIONS` en `account-state.rules.ts`.
4. **Una campaña cerrada no se reabre** (409 `CAMPAIGN_CLOSED`, regla que ya tenía el front) y **no se saca una zafra
   en uso** por ciclos o contratos (409 `CAMPAIGN_ZAFRA_IN_USE` con la lista). *Por qué:* reabrir dejaba el layout
   congelado y la historia editable; sacar una zafra dejaba ciclos y contratos apuntando a una zafra que la campaña
   no tiene. *Revertir:* el primer `if` y `assertZafrasUnused` en `CampaignBusiness.update`.
5. **Idempotencia por `Idempotency-Key`** en los POST con efecto en stock o con número (lista en el contrato de
   abajo; el alta de contratos de venta se sumó después, por la ex pregunta 9). Tabla `idempotency_keys` (única por cuenta + clave) escrita en la misma transacción que el efecto: dos
   pedidos simultáneos con la misma clave dejan un solo efecto y la misma respuesta (probado contra la base local).
   Sin header nada cambia. `POST /activities/:id/execute` ya era idempotente en el efecto (409 al repetir); con la
   clave además devuelve la primera respuesta. `POST /certificate-deposits` ya era idempotente por diseño (COE único
   y cada carta una vez) y no la lleva. *Revertir:* quitar `@IdempotencyKey()` de los controllers (el resto queda
   inerte) y, si se quiere, la tabla con una migración nueva.
6. **Dar de baja un contrato de venta libera lo comprometido no entregado**, en la misma transacción; reactivarlo lo
   compromete de nuevo. Entregar de más **no se bloquea**: la respuesta trae `overDeliveredKg`. *Por qué:* lo
   comprometido de un contrato dado de baja quedaba para siempre en `crop_balances`. *Revertir:* que
   `activationChanges` devuelva `commitChanges(before, after)` siempre.

## Preguntas abiertas

Lo que sigue siendo decisión de negocio. Cada una dice qué pasa hoy.

1. **Desarchivar** campos y lotes: hoy no hay forma. ¿Hace falta?
2. **Replicar el plan a un lote / crear ciclos sin fechas dos veces** duplica ciclos y labores. ¿Se exige que el
   lote destino no tenga plan en la campaña (como `copy-campaign`) o que dos ciclos sin fechas no convivan?
3. **Orden de trabajo:** dos secuencias (`CLIENT` de la orden de retiro y `WORK_ORDER`) pueden dar el mismo número a
   dos labores. ¿Una sola secuencia?
4. **Reserva sin dueño y `skipStock`:** `POST /stocks/reservations` (sin uso en el front), `releaseReserved` en el
   egreso manual «Labores» y `skipStock` en el retiro (el front ya no lo usa) mueven reservas o marcan retiros sin una
   orden detrás. ¿Se sacan? ¿El egreso debería controlar stock disponible (`actual − reservado`) en vez del actual?
5. ~~**Borrar la orden automática de una labor programada** desde `DELETE /withdrawal-orders/:id`.~~ Resuelta en
   `fix/e2e-back` (prueba comercial de 12-2026): 409 `WITHDRAWAL_ORDER_OF_ACTIVITY` (se libera desde la labor) y 409
   `WITHDRAWAL_ORDER_COMPLETED` para una orden completada.
6. **Entregar más kilos que los contratados:** hoy no se bloquea y se informa `overDeliveredKg`. ¿Hay una tolerancia
   a partir de la cual bloquear (o avisar distinto)? Bajar los kg del contrato tampoco mira lo entregado.
7. **Carta de porte `ISSUED`:** ¿existe en el proceso o se saca del enum? ¿Se anula un certificado cargado por error
   (hoy no hay salida de `DELIVERED`)?
8. **Login con licencia suspendida:** hoy da el mismo código que vencida (`LICENCE_EXPIRED`, con otro mensaje). ¿Se
   separa en `LICENCE_SUSPENDED` para que el front muestre otra pantalla?
9. **Permisos de menú en la API** (prueba comercial de 12-2026): hoy la API solo mira el rol; un `USER` sin el menú
   de órdenes de compra hizo `GET /purchase-orders` (200) y `POST /cost-expenses` (201). Los menús solo los aplica el
   front (como en el legacy). Propuesta, sin implementar porque necesita decisiones:
   - Decorador `@MenuAccess(<clave de menú>…)` en los controllers de datos de cuenta y un `MenuPermissionGuard`
     global después del `RolesGuard`: solo para `USER` (`ADMIN` y `GENERAL_ADMIN` pasan); los menús del usuario se
     leen en la misma lectura por request de `users` (`SESSION_STATE_SELECT` + `menuPermissions`), sin otra query.
     Sin el menú: 403 `MENU_NOT_ALLOWED`.
   - Mapeo: cada recurso a su menú para **escrituras** (`/purchase-orders` → Órdenes de compra, `/cost-expenses` →
     Costos y gastos, `/withdrawal-orders` → Órdenes de retiro, `/contract-sale-cereals` → Contratos…). Las
     **lecturas** se comparten entre pantallas (`/campaigns`, `/fields`, `/lots`, `/inputs`, `/deposits`,
     `/social-entities`, `/stocks` las usan casi todas) y no tienen un menú único.
   - Riesgos: los ids de `menu_modules` los elige el admin y vienen de CouchDB (no están en `seed.sql`): atar el
     código a esos ids acopla código y datos; haría falta una clave estable (la `route` o una columna `code`
     nueva, con migración). Hay flujos que escriben en recursos de otra pantalla (la labor programada crea órdenes de
     retiro, la ejecución mueve stock, la orden de trabajo toma numeradores): un USER con el menú de labores pero no
     el de órdenes de retiro quedaría trabado si el guard mira el endpoint y no el caso de uso.
   - Preguntas: ¿se controla solo la escritura o también la lectura? ¿Clave por `route` o una columna `code`? ¿El
     mapeo vive en el código (decoradores) o en una tabla editable desde el backoffice?

---

## Contrato para los frontends

Endpoints nuevos o cambiados en esta rama. Los errores tienen la forma de siempre:
`{ "code": "<BusinessErrorCode>", "message": "<texto en español>", "details"?: { … } }`.

### `PATCH /accounts/:id/licence` (nuevo, backoffice)

- Rol `GENERAL_ADMIN`, canal backoffice.
- Body (todos opcionales; no se aceptan otros campos):

  ```json
  {
    "licenceId": "uuid de una licencia de la cuenta (si no viene: la ACTIVE, si no la más nueva)",
    "endDate": "2027-12-31",
    "activeUsersAllowed": 5,
    "amountLicencesAllowed": 20,
    "status": "ACTIVE | SUSPENDED | INACTIVE"
  }
  ```

  `amountLicencesAllowed` son los lugares del licenciador (cuentas Cat B/C, lugares 1..N); antes solo se
  cargaba en el alta.

- 200: el detalle de la cuenta (mismo `AccountDetailDto` que `GET /accounts/:id`, con `licences[]` actualizadas).
- Errores:
  - 400 `LICENCE_END_DATE_INVALID`: `endDate` no posterior a hoy o anterior a `startDate`. `details { endDate, startDate }`.
  - 400 de validación: `status: "EXPIRED"` u otro valor, `activeUsersAllowed < 1`, `amountLicencesAllowed < 0`,
    campos desconocidos.
  - 409 `LICENCE_SEATS_IN_USE`: menos lugares que usuarios `ACTIVE`. `details { inUse, requested }`. También
    `amountLicencesAllowed` por debajo del lugar asignado más alto del licenciador:
    `details { highestAssignedSeat, requested }`.
  - 409 `ACCOUNT_CANCELLED`: la cuenta está `CANCELLED` (terminal); su licencia ya no se toca.
  - 409 `INVALID_LICENCE_STATE_TRANSITION`: por ejemplo `SUSPENDED` → `INACTIVE`. `details { from, to, allowed }`.
  - 404: la cuenta no existe, o `licenceId` no es de esa cuenta.
- Renovar una licencia vencida = mandar un `endDate` nuevo: vuelve a dejar entrar al front.

### `PATCH /accounts/:id` (cambiado, backoffice)

- Mismo body que antes. Si trae `status`, tiene que ser una transición permitida:

  | Desde | Hacia |
  |---|---|
  | `PENDING` | `ACTIVE`, `CANCELLED` |
  | `ACTIVE` | `INACTIVE`, `SUSPENDED`, `CANCELLED` |
  | `INACTIVE` | `ACTIVE`, `CANCELLED` |
  | `SUSPENDED` | `ACTIVE`, `CANCELLED` |
  | `CANCELLED` | — (terminal) |

  El mismo estado se acepta y no cambia nada.
- Error nuevo: 409 `INVALID_ACCOUNT_STATE_TRANSITION`, `details { from, to, allowed: [...] }` (sirve para armar el
  selector de estados con `allowed`).

### `POST /users/:id/deactivate` (cambiado)

- Error nuevo: 409 `INVALID_USER_STATE` con `details { state }` cuando el usuario está `SUSPENDED` o `CANCELLED`.
  El resto sigue igual (idempotente para `INACTIVE`).

### `PATCH /campaigns/:id` (cambiado, app)

- Errores nuevos:
  - 409 `CAMPAIGN_HAS_PENDING_ACTIVITIES` al cerrar con labores pendientes. `details { planned, scheduled }`.
  - 409 `CAMPAIGN_CLOSED` al reabrir una campaña cerrada (`state` `ACTIVE`/`INACTIVE`). El resto de la edición de una
    cerrada (nombre, fechas) sigue permitido.
  - 409 `CAMPAIGN_ZAFRA_IN_USE` al sacar de `zafras` una zafra que usan ciclos o contratos.
    `details { zafras: [..], cropCycles: [{ id, zafra, lotId }], saleContracts: [{ id, zafra, contractNumber }] }`.

### `GET|POST|PATCH /contract-sale-cereals…` (cambiado, app)

- La respuesta suma `overDeliveredKg` (número, ≥ 0): kilos entregados por certificados por encima de `kg`. No es un
  error; mostrarlo como aviso.
- `PATCH` con `isActive: false` libera lo comprometido no entregado; con `isActive: true` lo vuelve a comprometer.
- `PATCH` que cambia `campaignId`, `zafra` o `cropId` de un contrato que ya tiene entregas (certificados): 409
  `CONTRACT_HAS_DELIVERIES`, `details { deliveredKg }`. Lo entregado quedó en el resumen de la campaña + zafra +
  cultivo original; sin entregas el contrato se mueve entero como antes.

### Header `Idempotency-Key` (nuevo, opcional)

- Endpoints que lo aceptan:
  - `POST /stock-movements` (ingreso, egreso y la cosecha manual)
  - `POST /stock-movements/transfer`
  - `POST /stock-movements/transformation`
  - `POST /exit-fields`
  - `POST /withdrawal-orders`
  - `POST /withdrawal-orders/:id/withdrawals`
  - `POST /purchase-orders`
  - `POST /contract-sale-cereals` (repetido: el mismo contrato, un solo número y lo comprometido una sola vez)
  - `POST /activities/:id/execute` (asistente y confirmación rápida `{ date, quick: true }`)
- Valor: 1 a 100 caracteres `A-Z a-z 0-9 . _ : -` (sugerido: un UUID generado al abrir el formulario o al apretar el
  botón, y reusado en los reintentos de ese mismo envío). Un valor inválido da 400.
- Misma cuenta + clave + endpoint + body → la respuesta de la primera vez (mismo status 200/201 y mismo cuerpo), sin
  repetir el efecto. Vale también para dos pedidos simultáneos.
- Misma clave con otro endpoint u otro body → 409 `IDEMPOTENCY_KEY_REUSED`, `details { key, endpoint }`.
- Si el primer pedido falló (409, 400…), la clave no queda guardada: el reintento con la misma clave se procesa de
  nuevo.
- Sin header: todo igual que antes. CORS ya permite el header.
