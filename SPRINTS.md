# Pichanga Point — Plan de Sprints

> Plan de desarrollo por sprints **por alcance, sin fechas**: cada sprint cierra cuando su módulo cumple su Definición de Hecho, no cuando pasa el calendario. Un sprint toca **un solo módulo** (un *vertical slice* o una capa); ningún sprint toca dos módulos a la vez. Fuente de contratos: `docs/API.md`, `docs/DATABASE.md`, `docs/BACKEND.md`, `docs/FRONTEND.md`, `docs/DESIGN.md`; decisión de estructura: `ARCHITECTURE.md`.

## 1. Modelo de ramas y flujo

```text
main        ◀── solo desde DEVELOP, mediante PR. Cada merge a main es una versión verificable.
 │
DEVELOP     ◀── rama de integración permanente. Todo sprint se integra aquí primero.
 │
sprint/N-<modulo>   ◀── una rama por sprint, nacida de DEVELOP. Nunca de main.
```

Reglas:

1. **`main` protegida:** nadie hace push directo. Solo recibe `DEVELOP` vía PR con la suite completa verde.
2. **`DEVELOP` protegida:** solo recibe de ramas `sprint/N-<modulo>` (o fixes `fix/...`) mediante PR.
3. **Un sprint = una rama = un módulo.** Si durante un sprint aparece trabajo de otro módulo, se registra como tarea y se agenda al sprint de ese módulo; no se mezcla.
4. **Commits:** Conventional Commits, en unidades revisables (~400 líneas). Cada sprint abre con el commit de **tests (RED)** y cierra con el de **implementación (GREEN)** — ver §2.
5. **Merges:** sprint → `DEVELOP` (squash o merge por unidad); `DEVELOP` → `main` solo al cerrar un bloque coherente de sprints (normalmente al final de cada fase).

## 2. Reglas de calidad de tests (a prueba de fuego)

Estas reglas son bloqueantes para cualquier merge a `DEVELOP`. Un test que no las cumple no cuenta como cobertura.

1. **Test-first real:** el test se escribe y se observa **fallando (RED)** antes de escribir el código que lo hace pasar. Los commits del sprint van en orden: primero tests, después implementación.
2. **Derivados del contrato, no del código:** cada test cita la regla del contrato que cubre (`docs/API.md` §X, `docs/DATABASE.md` §Y). Si el test solo reproduce lo que la implementación ya hace, no es un test del contrato.
3. **Prohibido debilitar tests:** ningún `skip`, `only`, `todo` ni aserción relajada para que pase. Cambiar un test exige justificarlo en el PR con el contrato a la vista; el revisor revisa primero el diff de tests, después el de código.
4. **Todo test debe haber fallado al menos una vez.** Antes de aprobar un PR se corrobora que el test es sensible: si no puede fallar, no prueba nada y se descarta o corrige.
5. **Concurrencia, exclusión y notificaciones SOLO contra PostgreSQL 16 real** (Docker). Los errores `23P01`, `23505` y los `pg_notify` nunca se mockean: si el test no corre contra el motor, no cubre el riesgo.
6. **Diferencial:** al tocar código compartido (middlewares, `lib/`, esquemas TypeBox), se ejecutan también los comandos vecinos que lo usan y se comparan resultados; toda diferencia no pedida es una regresión que se fija con un test.
7. **Puerta de PR (local y CI):** `pnpm run typecheck`, `pnpm run test` y `pnpm run build` verdes. El CI de `DEVELOP` repite las tres; verde local sin verde CI no integra.
8. **Alcance mínimo honesto:** los dos escenarios críticos del negocio son bloqueantes y no pueden relajarse jamás: (a) dos `lock` concurrentes sobre el mismo horario → exactamente un `201` y un `409`; (b) un bloqueo vencido libera el horario para un nuevo usuario.

### Definición de Hecho (todo sprint)

- [ ] Tests RED escritos primero y commiteados antes que la implementación.
- [ ] Todos los tests del sprint en GREEN contra Postgres real cuando aplica.
- [ ] `typecheck` + `test` + `build` verdes en CI de la rama del sprint.
- [ ] Cero modificaciones de módulos fuera del alcance del sprint.
- [ ] `AGENTS.md`/`ARCHITECTURE.md`/`docs/` actualizados si el sprint cambió algo documentado.
- [ ] PR abierto hacia `DEVELOP` con el diff revisable y el checklist marcado.

## 3. Tabla resumen

| Sprint | Módulo (único) | Depende de | Entrega |
| :--- | :--- | :--- | :--- |
| S0 | Infraestructura (repo, DB, CI) | — | Proyecto vacío que compila, DB migrada y CI activo |
| S1 | Contratos + dominio puro de reservas | S0 | Esquemas TypeBox, errores, `domain.ts` con suite unitaria |
| S2 | Slice `auth` | S1 | Registro, login, logout, sesión cookie HttpOnly |
| S3 | Slice `catalog` | S0/S1 | Catálogo público, detalle y disponibilidad (solo lectura) |
| S4 | Slice `reservations` | S1, S2 | lock/confirm/cancel/my + double booking garantizado |
| S5 | Slice `events` | S0, S4 | Trigger NOTIFY, Hub SSE, actualización en vivo |
| S6 | Slice `admin` | S2, S4 | Agenda B2B, bloqueo manual, tarifas, estados |
| S7 | Frontend base + catálogo | S1, S3 | Tokens, layouts, `/` con filtros y paginado |
| S8 | Experiencia de reserva | S4, S5, S7 | `/canchas/[slug]`, grilla SSE, checkout de 10 min |
| S9 | Cuenta y mis reservas | S2, S7 | `/login`, `/registro`, `/mis-reservas` |
| S10 | Panel B2B | S6, S7 | `/panel`, `/panel/canchas` |
| S11 | Cierre MVP | Todos | Endurecimiento, auditoría UX, release a `main` |

### 3.1 Jerarquía de autoridad y plan de UI/Frontend

Toda tarea de UI/Frontend (S7–S10) obedece esta jerarquía, sin excepciones:

1. **`docs/FRONTEND.md` manda en arquitectura técnica:** Astro SSR, islas Preact + Signals (`client:load`/`client:visible`), Hono RPC como único cliente de datos, componentes estáticos en `.astro`, filtros y paginado por URL, cero JS innecesario.
2. **`docs/DESIGN.md` manda en tokens de color, estados semánticos, tipografía, secciones y copy:** cero jerga técnica visible, áreas táctiles ≥ 44px, `tabular-nums`, 12 complejos por página y 10 reservas por página.
3. **`references/` + `references/README.md` mandan únicamente en layout y densidad visual** al trabajar con la skill `Impeccable`; nunca en paleta, tipografía, copy ni funcionalidades. `references/README.md` mapea cada captura a su vista; **"Mis Reservas" no tiene referencia visual**.
4. **Secuencia obligatoria de construcción** (cada paso hereda componentes reales del anterior):
   - a) Tokens visuales, tipografía y layout base (header/navegación móvil y desktop).
   - b) Catálogo B2C y filtros (`01-catalogo-mobile.png`).
   - c) Detalle de cancha + isla de Selector de horarios con SSE (`02-selector-horarios-mobile.png`).
   - d) Vista "Mis Reservas" (sin referencia: solo `docs/DESIGN.md` y componentes de b y c).
   - e) Panel B2B con grilla semanal y drawer de gestión (`03-panel-b2b-grilla-desktop.png`).
5. **Criterio de cierre de cada tarea de UI:** verificación visual en móvil (`390x844`) y desktop (`1440x900`), cumplimiento de `docs/DESIGN.md` y ausencia total de términos técnicos en los textos de la interfaz.

## 4. Sprints en detalle

### S0 — Fundamentos e infraestructura
**Módulo:** estructura del proyecto, base de datos y CI. Ningún feature.
- **Alcance:** scaffold Astro SSR + TS estricto; puente `src/pages/_api/[...path].ts` → Hono (responde 404 vacío, sin rutas de negocio); Vitest; Postgres 16 en Docker para tests; migraciones SQL con el esquema completo de `docs/DATABASE.md` (tablas, enums, constraint anti overlap, trigger `notify_field_availability`); pipeline `db:codegen`; CI (typecheck/test/build) sobre `DEVELOP`.
- **Fuera de alcance:** cualquier endpoint de negocio, cualquier isla.
- **Tests primero (RED):**
  - `tests/integration/db/migrations.test.ts`: el esquema aplica limpio dos veces (idempotencia); insertar dos rangos que se solapan en la misma cancha con estados activos rechaza con `23P01` (`docs/DATABASE.md` §3); insertar `LOCKED` sin `expires_at` viola `chk_lock_has_expiry`; `UPDATE/INSERT` sobre `reservations` dispara `pg_notify` con `field_id` y `status` (§5).
- **Entregable:** `pnpm run typecheck|test|build` verdes en CI; la DB del esquema levanta con un comando.

### S1 — Contratos y dominio puro (el corazón test-first)
**Módulo:** `src/server/lib/errors.ts`, esquemas TypeBox compartidos, `features/reservations/domain.ts`. Sin DB, sin HTTP de negocio.
- **Alcance:** catálogo de errores y `errorHandler` con el formato `{ error: { code, message } }` (`docs/API.md` §2); esquemas TypeBox de todos los endpoints declarados en `docs/API.md` (aún sin handlers); `domain.ts`: máquina de estados (§4 de `docs/DATABASE.md`), validación de rangos (múltiplo de 60 min, no pasado, horizonte 14 días), cálculo de precio.
- **Fuera de alcance:** cualquier endpoint montado, middlewares de sesión, frontend.
- **Tests primero (RED)** — `tests/unit/domain.test.ts` + `tests/unit/errors.test.ts`, derivados 1:1 del contrato:
  - Cada transición válida del §4 acepta; cada inválida rechaza con el error de dominio correcto (LOCKED→CONFIRMED sí, CONFIRMED→LOCKED no, EXPIRED→* no, etc.).
  - Duración 59/61 min → inválida; 60/120 → válida. Slot en el pasado → inválido. Slot a 15 días → inválido; a 13 → válido.
  - `23P01` → `409 SLOT_ALREADY_TAKEN`; `23505` → `409 RESOURCE_ALREADY_EXISTS`; schema TypeBox inválido → `400 VALIDATION_ERROR`; error desconocido → `500` sin filtrar stack (§6 de `docs/BACKEND.md`).
- **Entregable:** la suite de dominio corre en milisegundos sin DB y queda como especificación ejecutable del negocio.

### S2 — Slice `auth`
**Módulo:** `src/server/features/auth/*`, `src/server/lib/{password,session}.ts`, `src/server/middleware/{auth,same-origin}.ts`.
- **Alcance:** `register`, `login`, `logout`, `me` (`docs/API.md` §A); scrypt; token de 32 bytes con hash SHA-256 en `sessions`; cookie `pp_session` con flags `HttpOnly, Secure, SameSite=Lax, Path=/`, 30 días.
- **Fuera de alcance:** `catalog`, `reservations`, `admin`, `events`, frontend.
- **Tests primero (RED)** — `tests/integration/auth.test.ts` + `tests/unit/password.test.ts`:
  - scrypt: hash/verificación correcta, verificación con contraseña errada falla, dos hashes del mismo password difieren (sal única).
  - `register` → `201` + cookie con los 4 flags + perfil sin `password_hash`; email duplicado → `409 RESOURCE_ALREADY_EXISTS`.
  - `login` correcto → `200` + cookie; contraseña errada → `401 UNAUTHORIZED`; el hash almacenado nunca coincide con el token plano.
  - `logout` → `204` y la sesión queda revocada en DB (la cookie vieja ya no autentica).
  - `me` sin sesión → `401`; con sesión válida → perfil; con sesión expirada → `401` (`expires_at > NOW()`).
- **Entregable:** autenticación stateful completa según `docs/BACKEND.md` §5.A.

### S3 — Slice `catalog`
**Módulo:** `src/server/features/catalog/*`. Solo lectura, público.
- **Alcance:** `GET /catalog/venues` (filtros `district`, `sport`, `q`, 12 por página), `GET /catalog/venues/:slug`, `GET /catalog/fields/:fieldId/availability` con fecha en `America/Lima` y UTC en el payload (`docs/API.md` §B).
- **Fuera de alcance:** mutaciones de cualquier tipo, `reservations`, frontend.
- **Tests primero (RED)** — `tests/integration/catalog.test.ts`:
  - Lista respeta filtros (distrito, deporte, búsqueda por nombre) y pagina de 12 (`docs/DESIGN.md` §3).
  - Detalle por slug inexistente → `404 NOT_FOUND`; activo vs cancha `is_active = false` no listada.
  - Availability: solo slots `LOCKED` (no vencidos), `CONFIRMED` y `BLOCKED_BY_ADMIN` aparecen ocupados; `CANCELLED`/`EXPIRED` no; precio y `isPriceVerified` correctos.
  - **Privacidad (bloqueante):** ningún payload público contiene nombre ni teléfono del reservador (`docs/API.md` §B nota).
- **Entregable:** catálogo público completo, consumible por el frontend sin cambios de contrato.

### S4 — Slice `reservations` (núcleo crítico del negocio)
**Módulo:** `src/server/features/reservations/*` (handlers + transacciones; `domain.ts` ya existe).
- **Alcance:** `lock`, `confirm`, `cancel`, `my` (`docs/API.md` §C); expiración perezosa en transacción; snapshot de precio (`price_cents`, `is_referential_price`); traducción `23P01` → `409`.
- **Fuera de alcance:** `admin`, `events`, frontend, cambios al esquema.
- **Tests primero (RED)** — `tests/integration/reservations.test.ts` (Postgres real, obligatorio):
  - **Fuego #1:** dos `lock` concurrentes (`Promise.all`) sobre el mismo slot → exactamente un `201` y un `409 SLOT_ALREADY_TAKEN` (`docs/BACKEND.md` §7.1).
  - **Fuego #2:** crear `LOCKED`, vencerlo (`expires_at` en el pasado), un segundo usuario toma el mismo horario → `201`, y el primero queda `EXPIRED` (§7.2).
  - Confirmar fuera de tiempo → `410 LOCK_EXPIRED`; confirmar de otro usuario → `403`; `LOCKED` sin `expires_at` imposible por CHECK.
  - Cancel desde `LOCKED` y desde `CONFIRMED` → `CANCELLED`; confirm desde `EXPIRED` → error; cancel libera el slot para el siguiente test.
  - `my` lista próximas e historial con complejo, cancha y estado; sin datos de otros usuarios.
  - Precio: usa `default_hourly_price_cents` de la cancha y `is_referential_price` acorde.
- **Entregable:** el flujo de reserva garantizado por el motor, no por la aplicación.

### S5 — Slice `events` (tiempo real)
**Módulo:** `src/server/features/events/*`, `src/server/db/listener.ts`.
- **Alcance:** conexión única `LISTEN field_availability_changed`; Hub `Map<fieldId, Set<SSEWriter>>`; `GET /events/fields/:fieldId` SSE con `slot_updated`; liberación de writers en `onAbort` (`docs/API.md` §E, `docs/BACKEND.md` §5.C).
- **Fuera de alcance:** trigger SQL (ya migrado en S0), cualquier otro slice, frontend.
- **Tests primero (RED)** — `tests/integration/events.test.ts` (Postgres real + cliente SSE de test):
  - INSERT y UPDATE de status sobre `reservations` llegan como `slot_updated` con `fieldId`, `reservationId`, `status` — y sin nombre/teléfono.
  - Suscriptor de la cancha A no recibe eventos de la cancha B.
  - Dos suscriptores de la misma cancha reciben ambos; al cerrar uno (`onAbort`) el Hub lo elimina (el otro sigue recibiendo; el Set se vacía al cerrar todos).
  - La caída de la conexión dedicada se recupera (reintento de `LISTEN`) sin fugas de writers.
- **Entregable:** grilla actualizable en vivo sin Redis, verificada con dos clientes concurrentes.

### S6 — Slice `admin`
**Módulo:** `src/server/features/admin/*` + `middleware/require-role.ts` (guard definitivo).
- **Alcance:** `GET admin/venues/:venueId/schedule`, `POST admin/fields/:fieldId/block`, `PATCH pricing`, `PATCH reservations/:id/status` (`docs/API.md` §D).
- **Fuera de alcance:** endpoints de jugador, frontend.
- **Tests primero (RED)** — `tests/integration/admin.test.ts`:
  - PLAYER en endpoints admin → `403`; sin sesión → `401`.
  - **Propiedad (bloqueante):** `VENUE_ADMIN` de otro complejo → `403`/`404`; la query incluye `WHERE venues.owner_id = user.id` (`docs/BACKEND.md` §8.3).
  - Schedule incluye `bookedBy` (nombre, teléfono, `isManualGuest`) y notas — solo aquí, nunca en endpoints públicos.
  - Block manual → `BLOCKED_BY_ADMIN` con invitado; intento sobre slot activo → `409 SLOT_ALREADY_TAKEN` (mismo constraint).
  - Pricing → `is_price_verified = true` automáticamente; status → cancela `CONFIRMED` y libera `BLOCKED_BY_ADMIN`.
- **Entregable:** panel B2B servido con autorización en dos capas (rol + propiedad).

### S7 — Frontend base + catálogo público
**Módulo:** `src/styles/global.css`, `src/layouts/*`, `src/components/*`, `src/pages/index.astro`, `src/islands/CatalogFilters.tsx`, `src/lib/{api,format}.ts`.
- **Autoridad UI:** `docs/FRONTEND.md` (técnica) > `docs/DESIGN.md` (tokens, estados, copy) > `references/README.md` (solo layout y densidad con la skill `Impeccable`).
- **Tareas UI (en orden):**
  - a) Tokens de `docs/DESIGN.md` en Tailwind v4; tipografía `Inter` con `tabular-nums`; `BaseLayout`, header y navegación móvil (`BottomNav`) y desktop.
  - b) Catálogo B2C `/` con grilla de complejos (móvil 1 / tablet 2 / desktop 3 columnas), `VenueCard` (5 datos exactos), `PriceBadge` ("Referencial"), `Pagination` SSR de 12; filtros y deporte por URL (`?district=&sport=&page=`); `format.ts` (céntimos → `S/ 120`, hora Lima, `tabular-nums`). Layout y densidad según `01-catalogo-mobile.png` vía `references/README.md`.
- **Cierre de cada tarea UI:** verificación visual en móvil (`390x844`) y desktop (`1440x900`), cumplimiento de `docs/DESIGN.md` y ausencia total de términos técnicos en los textos de la interfaz.
- **Fuera de alcance:** `/canchas/*`, `/panel/*`, islas de reserva, endpoints nuevos.
- **Tests primero (RED)** — `tests/unit/frontend/format.test.ts` + `tests/unit/frontend/catalog-url.test.ts` (lógica de islas, sin DOM pesado):
  - Formato de moneda: `12000 → "S/ 120"`, `12500 → "S/ 125.50"`, `0 → "Gratis"`. Hora UTC → Lima correcta en ambos lados de medianoche.
  - Serialización/parseo de filtros a URL: los parámetros round-trip; parámetros desconocidos se ignoran sin romper; el botón Atrás mantiene el estado (history).
  - Regla estructural: `lib/api.ts` es el único punto de red; el lint del CI falla ante `fetch(` fuera de `src/lib/`.
- **Entregable:** catálogo navegable mobile-first, cero JS en componentes estáticos.

### S8 — Experiencia de reserva
**Módulo:** `src/pages/canchas/[slug].astro`, `src/islands/{BookingGrid,LockCheckoutSheet}.tsx`.
- **Autoridad UI:** `docs/FRONTEND.md` (técnica) > `docs/DESIGN.md` (tokens, estados, copy) > `references/README.md` (solo layout y densidad con la skill `Impeccable`).
- **Tarea UI (c):** ficha de complejo (cabecera, Maps, teléfono), selector de cancha, tira de 7 días, grilla 07:00–23:00 con estados del §2 de `docs/DESIGN.md`; barra inferior sticky; `LockCheckoutSheet` con reloj 10:00 y confirmación; hidratación con datos SSR iniciales; SSE por cancha. Layout y densidad según `02-selector-horarios-mobile.png` vía `references/README.md`; sin calendario mensual ni funciones ajenas al MVP.
- **Cierre de tarea UI:** verificación visual en móvil (`390x844`) y desktop (`1440x900`), cumplimiento de `docs/DESIGN.md` y ausencia total de términos técnicos en los textos de la interfaz.
- **Fuera de alcance:** backend (contratos congelados en S4/S5), panel, auth UI.
- **Tests primero (RED)** — `tests/unit/frontend/booking-grid.test.ts` (máquina de estados de la isla, Postgres real en el extremo vía S4/S5 ya probados):
  - Llegada de `slot_updated` cambia **solo** la celda afectada en el Signal (las demás no re-renderizan).
  - `409` en lock → celda pasa a ocupada + mensaje humano exacto: *"Ese horario acaba de ser tomado. Elige otra hora disponible."* (cero jerga técnica, `docs/DESIGN.md` §1).
  - Countdown: al llegar a `00:00` se cancela el flujo, se refresca la grilla y se informa con lenguaje de usuario; el reloj usa `tabular-nums`.
  - Reconnexion de EventSource tras caída: la grilla se rehidrata desde SSR, no queda zombie.
- **Entregable:** reservar una pichanga en 3 toques desde el celular, en vivo y sin recargas.

### S9 — Cuenta y mis reservas
**Módulo:** `src/pages/{login,registro,mis-reservas}.astro`, `src/islands/AuthForm.tsx`.
- **Autoridad UI:** `docs/FRONTEND.md` (técnica) > `docs/DESIGN.md` (tokens, estados, copy) > `references/README.md`; esta vista no tiene referencia visual.
- **Tareas UI:**
  - Acceso (pre-requisito de `PLAYER`, scope vigente): `AuthForm` en `/login` y `/registro` con validación instantánea y errores en lenguaje de usuario.
  - d) Vista "Mis Reservas" (`/mis-reservas`): próximas pichangas con cancelación + historial paginado de 10 (`docs/DESIGN.md` §3). Derivada estrictamente de `docs/DESIGN.md` §3 (Página 3) y `docs/FRONTEND.md`, reutilizando tokens, bordes `1px`, badges y anatomía de tarjetas de `VenueCard`/`PriceBadge` (S7-b) y del selector de horarios (S8-c); sin referencia externa y sin improvisar estilos.
- **Cierre de cada tarea UI:** verificación visual en móvil (`390x844`) y desktop (`1440x900`), cumplimiento de `docs/DESIGN.md` y ausencia total de términos técnicos en los textos de la interfaz.
- **Fuera de alcance:** backend (S2/S4 congelados), panel, catálogo.
- **Tests primero (RED)** — `tests/unit/frontend/auth-form.test.ts` + `tests/integration/my-reservations-ui.test.ts` (vía cliente RPC contra Postgres real):
  - Validación: email inválido, password corto, teléfono requerido — mensajes del formulario, nunca códigos HTTP.
  - `401` en cancel → redirige a `/login` con el flujo intacto (sin perder la página destino).
  - Cancelación de próxima reserva desaparece de próximas y aparece en historial como cancelada.
- **Entregable:** ciclo de vida completo del jugador sin tocar el backend.

### S10 — Panel B2B
**Módulo:** `src/layouts/AdminLayout.astro`, `src/pages/panel/*`, `src/islands/admin/*`.
- **Autoridad UI:** `docs/FRONTEND.md` (técnica) > `docs/DESIGN.md` (tokens, estados, copy) > `references/README.md` (solo layout y densidad con la skill `Impeccable`).
- **Tarea UI (e):** `AdminLayout`, `/panel` con agenda semanal por cancha y fecha, resumen del día (*N horas reservadas · M libres*), datos del jugador (nombre, teléfono, llamar/WhatsApp), bloqueo manual en 2 clics mediante drawer de gestión y `/panel/canchas` con editor de tarifas y estado verificado. Layout y densidad según `03-panel-b2b-grilla-desktop.png` vía `references/README.md`, usando tokens, azul marino y estados de `docs/DESIGN.md` §3 (nunca la paleta de la captura).
- **Cierre de tarea UI:** verificación visual en móvil (`390x844`) y desktop (`1440x900`), cumplimiento de `docs/DESIGN.md` y ausencia total de términos técnicos en los textos de la interfaz.
- **Fuera de alcance:** backend (S6 congelado), sitio público.
- **Tests primero (RED)** — `tests/unit/frontend/admin-schedule.test.ts` + integración vía RPC:
  - Bloqueo manual crea `BLOCKED_BY_ADMIN` con invitado; solapado → mensaje humano de conflicto.
  - Edición de tarifa refleja `is_price_verified` al recargar; valor inválido (negativo) rechazado en el formulario antes de salir.
  - Cambiar de fecha/cancha no re-descarga toda la página (estado por Signals), y la agenda respeta el huso Lima.
- **Entregable:** el dueño administra su complejo sin llamadas al desarrollador.

### S11 — Cierre MVP y release
**Módulo:** transversal de verificación (sin features nuevos).
- **Alcance:** auditoría de jerga técnica en toda la UI (cero API/SSE/DB/HTTP visibles); áreas táctiles ≥ 44px; contraste bajo sol; estados vacíos y de error de red; `pnpm run build` de producción; re-lectura de `AGENTS.md`/`ARCHITECTURE.md`/`docs/` contra lo construido; PR `DEVELOP` → `main`.
- **Fuera de alcance:** cualquier feature nuevo; lo que no alcance se agenda como fase 2.
- **Tests primero (RED)** — `tests/e2e/smoke.test.ts`: el recorrido feliz completo contra Postgres real — registro → login → buscar complejo → availability → lock → confirm → visible en `my` → visible en agenda admin con datos del jugador → cancel → horario libre de nuevo.
- **Entregable:** MVP en `main`, versionado y reproducible desde cero (docker + migraciones + seed).

## 5. Reglas de distribución de carga

1. **Un módulo por sprint** (tabla §3). Los módulos se tocan solo a través de sus contratos ya congelados: un sprint consume slices anteriores vía API, nunca edita su código.
2. **Cambiar un contrato congelado** (payload, esquema TypeBox, DDL) requiere: entrada en `docs/API.md`/`docs/DATABASE.md` primero, regeneración de `types.generated.ts`, y re-ejecución del diferencial (§2.6) sobre los módulos afectados en su propio sprint de ajuste.
3. **Los dos tests de fuego (§2.8) se re-ejecutan completos en cada sprint** que toque `reservations`, `admin` o el esquema de DB, aunque ese sprint no los haya modificado.
4. **Nada entra a `main` sin haber vivido en `DEVELOP`** y sin su checklist de Definición de Hecho completo.
