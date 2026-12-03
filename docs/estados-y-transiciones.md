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

Lo arreglado en esta rama está marcado **[arreglado]**.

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
| `SUSPENDED`/`CANCELLED` → `INACTIVE` | `POST /users/:id/deactivate` | **Permitido**: después se puede reactivar. Ver preguntas | `users.business.ts:154` | sin test (a propósito, ver preguntas) |
| cualquiera bloqueado → (sin acceso) | cada request | `INACTIVE`/`SUSPENDED`/`CANCELLED` → 401 `USER_INACTIVE` | `auth.business.ts:110` | `auth.business.spec` |

Hallazgos:

- **Inalcanzable:** `SUSPENDED` y `CANCELLED`. Ningún endpoint los escribe; el login y el `JwtStrategy` sí los
  bloquean. Quién los pone y cómo se sale es decisión de negocio (pregunta 1).
- Un `SUSPENDED` o `CANCELLED` se puede «lavar»: desactivar lo deja `INACTIVE` y desde ahí se reactiva. Hoy no
  pasa porque nadie llega a esos estados.

## 2. Cuenta (`accounts.status`: `AccountStatus`)

Estados: `PENDING` · `ACTIVE` · `INACTIVE` · `SUSPENDED` · `CANCELLED`.

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `ACTIVE` (o el del body) | `POST /accounts` (GENERAL_ADMIN, backoffice) | `dto.status ?? ACTIVE` | `account.business.ts:90` | `account.business.spec` |
| cualquiera → cualquiera | `PATCH /accounts/:id` (GENERAL_ADMIN, backoffice) | Sin regla de transición | `account/account.service.ts:30` | `account.service.spec` (nuevo) |
| no `ACTIVE` → (sin acceso) | login / cada request | Solo `ACTIVE` entra; el resto 403 en el login y 401 en el request siguiente | `auth.business.ts:44,117` | `auth.business.spec` (los 4 estados, nuevo) |

Hallazgos:

- El schema pone `PENDING` por defecto pero el alta pone `ACTIVE`: `PENDING` solo aparece si el backoffice lo manda.
- Todas las transiciones son libres y ninguna tiene efecto más allá del login (no se deshabilita en Cognito, no se
  liberan lugares). Pregunta 2.

## 3. Licencia (`licences.status`: `LicenceStatus` + `startDate`/`endDate`)

Estados guardados: `ACTIVE` · `INACTIVE` · `EXPIRED` · `SUSPENDED`. Estado efectivo: «vigente» si `ACTIVE` y hoy
entre `startDate` y `endDate` (el día final cuenta entero).

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `ACTIVE` | `POST /accounts` | Siempre `ACTIVE` | `account.business.ts:102,133` | `account.business.spec` |
| vigente → vencida | (el tiempo) | Se calcula en el login, no se escribe | `auth.business.ts:148` | `auth.business.spec` |

Hallazgos:

- **Inalcanzable:** `INACTIVE`, `EXPIRED`, `SUSPENDED`. No hay módulo de licencias: no hay endpoint que cambie el
  estado, las fechas ni `activeUsersAllowed` después del alta.
- **Sin salida:** una licencia vencida no se puede renovar por API. Al pasar `endDate` nadie de la cuenta entra al
  front hasta que se toque la base a mano. Pregunta 3.

## 4. Campaña (`campaigns.state`: `CampaignState`)

Estados: `ACTIVE` · `INACTIVE` (se comporta como activa) · `CLOSED` (solo lectura para plan, labores, gastos,
recorridas y análisis; congela el layout).

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → cualquiera | `POST /campaigns` | Crea o comparte layout; si nace `CLOSED` congela el layout **en la misma transacción** **[arreglado]** | `campaign/businessLogic/campaign.business.ts:27-37` | `campaign.service.spec` «born CLOSED» (nuevo) |
| `ACTIVE`/`INACTIVE` → `CLOSED` | `PATCH /campaigns/:id` | **409 `CAMPAIGN_HAS_PENDING_ACTIVITIES`** si tiene labores `PLANNED` o `SCHEDULED` (con la cantidad de cada una) **[arreglado]**; campaña bloqueada `FOR UPDATE`; congela el layout en la misma transacción **[arreglado]** | `campaign.business.ts:45-70` | `campaign.service.spec` (4 tests nuevos) |
| `ACTIVE` ↔ `INACTIVE` | `PATCH /campaigns/:id` | Libre | `campaign.business.ts:45` | `campaign.service.spec` |
| `CLOSED` → `ACTIVE`/`INACTIVE` | `PATCH /campaigns/:id` | **Permitido** (reapertura). El layout queda congelado | `campaign.business.ts:45` | sin test (pregunta 4) |
| `CLOSED` → `CLOSED` (cambia layout) | `PATCH /campaigns/:id` | 409 `LOT_LAYOUT_LOCKED` | `campaign.business.ts:113` | `campaign.service.spec` |
| cualquiera → borrada | `DELETE /campaigns/:id` | Con referencias (ciclos, stock, órdenes…) la FK `RESTRICT` lo impide | `campaign.business.ts:75` | `campaign.service.spec` |

Hallazgos:

- **Arreglado:** el cierre no miraba las labores. Una labor `SCHEDULED` de una campaña cerrada quedaba con su stock
  reservado para siempre: ejecutarla, borrarla o desprogramarla pasa por `openCycle` y da 409 `CAMPAIGN_CLOSED`
  (`activity.business.ts:307`). El front ya lo impedía; ahora lo impide el back.
- **Arreglado (no atómica):** cambiar el estado y congelar el layout eran dos escrituras sueltas en el service.
- Carrera que queda: el cierre bloquea la fila de la campaña, pero el alta de una labor no la bloquea (bloquea el
  ciclo). Una labor creada en el mismo instante que el cierre podría quedar en la campaña cerrada. Ventana muy chica.
- Cambiar `zafras` de una campaña no valida que ciclos, stock o contratos usen la zafra que se saca (pregunta 5).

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

**Sin salida:** no hay desarchivar (pregunta 6).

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
ciclo sin fechas en el mismo lote. Pregunta 7.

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
| `EXECUTED` → `EXECUTED` | repetir `execute` | 409 `ACTIVITY_EXECUTED`, sin segundo egreso (idempotente) | `execution.rules.ts:24` | `activity-execute.business.spec` «executing twice» (nuevo) |
| `PLANNED` → `EXECUTED` | `execute` | 409 `ACTIVITY_NOT_SCHEDULED` | `execution.rules.ts:28` | `activity-execute.business.spec` |
| — → `EXECUTED` por body | `POST`/`PATCH` | El DTO solo acepta `PLANNED`/`SCHEDULED` (400) | `activity/dto/activity-input.dto.ts:82,99` | `activity-input.dto.spec` (nuevo) |
| `PLANNED`/`SCHEDULED` → borrada | `DELETE /activities/:id` | Libera la orden; con retiros 409; `EXECUTED` 409 | `activity.business.ts:141` | `activity.business.spec` (PLANNED sin orden, nuevo) |
| cualquiera, campaña cerrada | `PATCH`/`DELETE`/`execute` | 409 `CAMPAIGN_CLOSED` | `activity.business.ts:307` | `activity.business.spec` (nuevo), `activity-execute.business.spec` |
| sin número → con número | `POST /activities/:id/work-order` | Una vez; el de su orden de retiro o el próximo `WORK_ORDER`; reimprimir lo conserva | `activity.business.ts:72` | `activity-work-order.business.spec` |

Hallazgos:

- La orden de trabajo usa el número de la orden de retiro (numerador `CLIENT`) si la labor tiene una, o el numerador
  `WORK_ORDER` si no: dos labores pueden imprimir el mismo número. Es el punto abierto del informe de noviembre;
  sigue igual (pregunta 8).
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
  así que el flag quedó como un camino para dejar órdenes «retiradas» sin mover stock (pregunta 9).
- `DELETE /withdrawal-orders/:id` acepta la orden `AUTOMATIC` de una labor `SCHEDULED`: la labor queda programada
  sin reserva (la FK pasa a `NULL`) hasta la próxima edición. El front de hoy no expone ese borrado (pregunta 10).
- **No idempotente (acotado):** repetir un retiro de una orden `PARTIAL` vuelve a retirar si todavía hay pendiente;
  nunca más que lo pedido. No hay forma de distinguir un reintento de un segundo retiro real.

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

- **No idempotente:** movimientos, transferencias y transformaciones no tienen clave de idempotencia: un reintento
  tras un timeout descuenta dos veces (pregunta 11).
- `POST /stocks/reservations` y `releaseReserved` en `POST /stock-movements` mueven la reserva **sin dueño**: rompen
  la regla «lo reservado es la suma de lo pendiente de las órdenes». El front actual no llama a
  `/stocks/reservations`, pero sí manda `releaseReserved` en el egreso manual de tipo «Labores»: si se usa con una
  labor programada, libera la reserva de su orden y después la ejecución vuelve a descontar (doble egreso) y libera
  reserva de otra orden de la misma fila (pregunta 12).
- Un egreso controla `currentStock`, no `currentStock − reservedStock`: se puede sacar stock reservado para una
  labor. Es una decisión (la reserva es informativa) que conviene confirmar (pregunta 12).

## 11. Salida de campo (`exit_fields`)

Sin estado: nace y no cambia (no hay `PATCH` ni `DELETE`). El alta es una transacción con su egreso
(`exit-field/businessLogic/exit-field.business.ts:44`, `exit-field.business.spec`).
**No idempotente:** un reintento del alta crea otra salida y descuenta otra vez (pregunta 11).

## 12. Contrato de venta de cereal (`contract_sale_cereals.isActive` + fechas de entrega `isCompleted`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → activo | `POST /contract-sale-cereals` | Número `CEREAL_SALE_CONTRACT` + fechas + comprometido, una transacción | `contract-sale-cereal/businessLogic/contract-sale-cereal.business.ts:76` | `contract-sale-cereal.business.spec` |
| activo → activo (editar) | `PATCH /contract-sale-cereals/:id` | Contrato bloqueado; solo la diferencia de kg; fechas ≤ kg del contrato (400) | `contract-sale-cereal.business.ts:123` | `contract-sale-cereal.business.spec` |
| activo ↔ inactivo | `PATCH` `isActive` | Libre; **lo comprometido queda** | `contract-sale-cereal.business.ts:55` | `contract-sale-cereal.business.spec` (nuevo, documenta lo actual) |
| fecha pendiente ↔ completada | `PATCH /contract-sale-cereals/:id/delivery-dates/:dateId` | Libre; una escritura | `contract-sale-cereal/contract-sale-cereal.service.ts:51` | `contract-sale-cereal.service.spec` |

Hallazgos (preguntas 13 y 14): dar de baja un contrato no libera lo comprometido; bajar los kg del contrato no se
compara con lo ya entregado por certificados (solo con las fechas programadas). El alta repetida crea otro contrato
y compromete otra vez (no idempotente, como toda alta con numerador).

## 13. Carta de porte (`transport_documents.status`: `TransportDocumentStatus`)

| Origen → destino | Endpoint | Regla | Código | Test |
|---|---|---|---|---|
| — → `GENERATED` | `POST /transport-documents` | El body no trae estado; número único por cuenta (409) | `transport-document/businessLogic/transport-document.business.ts:99` | `transport-document.business.spec` |
| `GENERATED` → `GENERATED` | `PATCH /transport-documents/:id` | Fila bloqueada | `transport-document.business.ts:122` | `transport-document.business.spec` |
| `GENERATED` → `DELIVERED` | `POST /certificate-deposits` | Todas o ninguna, en orden de id; ya entregada 409 | `transport-document.business.ts:142` | `transport-document.business.spec`, `certificate-deposit.business.spec` |
| `DELIVERED` → (editar) | `PATCH` | 409 `TRANSPORT_DOCUMENT_DELIVERED` | `transport-document.business.ts:127` | `transport-document.business.spec` |

**Inalcanzable:** `ISSUED` (igual que en el front viejo, que lo leía y nadie lo escribía). `DELIVERED` no tiene
salida porque el certificado no se borra (pregunta 15).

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
| No hay reapertura de campaña | **El back la permite** | pregunta 4 |
| Campaña cerrada = solo lectura (plan, valorización, gastos) | Sí: ciclos, labores, valorización, gastos, recorridas, análisis | specs de cada módulo |
| Borrar una zafra del plan borra sus actividades; no si alguna ya es labor | `assertCycleDeletable` | `crop-cycle.business.spec` |
| «Borrar valorización» borra solo precios | `clearValuation` | `crop-cycle.business.spec` |
| Copias nacen pendientes y sin valorizar | Sí | `crop-cycle.business.spec` |
| Doble click en crear zafra / replicar / copiar plan no duplica | Copiar: sí (409). **Replicar y crear ciclos sin fechas: duplica** | pregunta 7 |
| Salida de campo descuenta una sola vez | Una transacción. **El reintento duplica** | pregunta 11 |
| Una sola fila de stock por clave | Índice único `NULLS NOT DISTINCT` + `ON CONFLICT` | `stock.business.spec` |
| Contrato: número único y edición real con diferencia de kg | Sí | `contract-sale-cereal.business.spec` |
| Lo entregado no supera lo contratado (en el front era solo un texto) | Solo fechas ≤ kg; lo entregado por certificados no se compara | pregunta 14 |
| Carta entregada bloqueada; una carta en un solo certificado; certificado entero o nada | Sí | `transport-document.*.spec`, `certificate-deposit.business.spec` |
| Gasto único por lote; campaña cerrada sin gastos | Sí | `campaign-expense.business.spec` |
| Orden de trabajo con una sola secuencia (abierto en noviembre) | Sigue abierto | pregunta 8 |

---

## Preguntas abiertas

Decisiones de negocio que no se tomaron acá. Cada una dice qué pasa hoy.

1. **Usuarios `SUSPENDED` y `CANCELLED`.** Nadie los escribe. ¿Quién puede ponerlos (GENERAL_ADMIN, ADMIN de la
   cuenta), desde qué estado, y cómo se sale? Hoy además un `SUSPENDED` desactivado pasa a `INACTIVE` y se puede
   reactivar: ¿se bloquea `deactivate` para esos estados?
2. **Estado de la cuenta.** El `PATCH` acepta cualquier transición. ¿Hay transiciones prohibidas (por ejemplo salir
   de `CANCELLED`)? ¿Suspender la cuenta debería deshabilitar a sus usuarios en Cognito o alcanza con el 401?
3. **Licencias.** No hay API para renovar, extender `endDate`, cambiar lugares ni pasar a `SUSPENDED`/`INACTIVE`. Una
   licencia vencida deja a la cuenta afuera hasta tocar la base. ¿Se agrega un endpoint de backoffice?
4. **Reabrir una campaña cerrada.** El back lo permite (`PATCH state`), el front viejo no. ¿Se prohíbe (409), se
   permite solo a GENERAL_ADMIN, o se permite y se descongela el layout?
5. **Sacar una zafra de la campaña** que usan ciclos, stock o contratos: hoy se acepta sin aviso. ¿409?
6. **Desarchivar** campos y lotes: hoy no hay forma. ¿Hace falta?
7. **Replicar el plan a un lote / crear ciclos sin fechas dos veces** duplica ciclos y labores. ¿Se exige que el
   lote destino no tenga plan en la campaña (como `copy-campaign`) o que dos ciclos sin fechas no convivan?
8. **Orden de trabajo:** dos secuencias (`CLIENT` de la orden de retiro y `WORK_ORDER`) pueden dar el mismo número a
   dos labores. ¿Una sola secuencia?
9. **`skipStock`** en el retiro: el front ya no lo usa. ¿Se saca? Hoy permite marcar líneas como retiradas sin mover
   stock, y la ejecución de la labor después no descuenta lo «retirado».
10. **Borrar la orden automática de una labor programada** desde `DELETE /withdrawal-orders/:id`: ¿409 («borrala desde
    la labor») o se permite?
11. **Idempotencia de las altas con efecto en stock** (movimientos, transferencias, transformaciones, salidas de
    campo, retiros): ¿se agrega una clave de idempotencia (`Idempotency-Key` o un id generado por el front)?
12. **Reserva sin dueño:** `POST /stocks/reservations` (sin uso en el front) y `releaseReserved` en el egreso manual
    «Labores». ¿Se sacan? ¿El egreso debería controlar stock disponible (`actual − reservado`) en lugar del actual?
13. **Dar de baja un contrato de venta** (`isActive: false`): ¿libera lo comprometido en `crop_balances`?
14. **Lo entregado de un contrato** puede superar sus kg (bajar los kg no mira los certificados). ¿409?
15. **Carta de porte `ISSUED`:** ¿existe en el proceso o se saca del enum? ¿Se anula un certificado cargado por error
    (hoy no hay salida de `DELIVERED`)?
