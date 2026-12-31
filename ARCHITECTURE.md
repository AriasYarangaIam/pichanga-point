# Pichanga Point — Arquitectura Principal

> Documento maestro de arquitectura. Los detalles específicos de cada capa viven en `docs/`; este documento describe cómo encajan las piezas, las decisiones transversales y las reglas que no se negocian.

## 1. Visión General

Pichanga Point es una plataforma **B2B2C** para reservar canchas deportivas (pichangas) en Perú. Un jugador descubre complejos deportivos por distrito, ve la grilla de horarios en tiempo real y reserva en 3 toques desde el celular; el dueño del complejo administra su agenda y tarifas desde un panel.

La decisión estructural más importante: **un solo artefacto desplegable**, no microservicios. Todo el sistema es un monolito modular Astro SSR que monta un BFF interno con Hono.

```text
                    ┌─────────────────────────────────────────────┐
                    │        UN ARTEFACTO (Astro SSR + Node)      │
                    │                                             │
  Navegador ───────▶│  Páginas .astro (HTML SSR)                  │
  (mobile-first)    │  + Islas Preact (solo lo interactivo)       │
                    │  + Hono RPC (cliente tipado src/lib/api.ts) │
                    │         │                                   │
                    │         ▼ (mismo origen, sin CORS)          │
                    │  /_api/v1/*  →  Hono BFF                    │
                    │    ├─ Vertical Slices (features/)           │
                    │    ├─ Functional Core (dominio puro)        │
                    │    └─ Kysely (SQL tipado)                   │
                    │         │                                   │
                    │         ▼                                   │
                    │  PostgreSQL 16+                             │
                    │    ├─ tstzrange + btree_gist (anti overlap) │
                    │    ├─ Expiración perezosa (sin Redis)       │
                    │    └─ LISTEN/NOTIFY → SSE Hub → Islas       │
                    └─────────────────────────────────────────────┘
```

## 2. Stack y Restricciones Duras

| Área | Tecnología | Prohibido |
| :--- | :--- | :--- |
| UI | Astro SSR (`.astro` por defecto) + Preact + `@preact/signals` en `src/islands/` | React, MUI, Chakra, AntD, librerías de UI pesadas |
| Datos | Kysely con tipos de `kysely-codegen` | Prisma, Drizzle, TypeORM, Redis |
| Contratos | TypeBox en el server, Hono RPC (`hc<AppType>`) en el cliente | Zod, `fetch` sin tipar |
| Consistencia | PostgreSQL: `tstzrange` + `btree_gist` + expiración perezosa en transacción | Locks en memoria, jobs externos |
| UX | Cero jerga técnica visible (sin API, SSE, MVP, DB ni códigos HTTP) | Mensajes de error crudos en pantalla |

Estas restricciones son decisiones tomadas, no sugerencias: cualquier cambio requiere actualizar este documento y el `AGENTS.md` correspondiente.

## 3. Fronteira de Responsabilidades

### 3.1 Frontend (Astro SSR + Preact)
- **Astro** renderiza el HTML inicial con datos ya cargados: cero pantallas de carga en la primera vista.
- **Islas Preact** únicamente donde existe estado reactivo: filtros del catálogo, grilla de reserva con SSE, checkout con temporizador, panel B2B y formularios de autenticación.
- **Componentes `.astro` estáticos** (VenueCard, Pagination, BottomNav) no llevan JS al cliente.
- Filtros y paginado viven en la **URL** (`?district=Miraflores&sport=FUTBOL_7&page=1`): enlaces compartibles por WhatsApp y botón Atrás funcional.
- El cliente consume la API **exclusivamente** vía `src/lib/api.ts` (Hono RPC).

### 3.2 BFF Interno (`/_api/v1/*`, Hono)
- No es una API pública: **same-origin** sin CORS, sesión por cookie `pp_session` (`HttpOnly`, `Secure`, `SameSite=Lax`).
- Valida entradas con **TypeBox**; exporta `AppType` para el RPC tipado del frontend.
- Organizado por **Vertical Slices** (`src/server/features/`): auth, catalog, reservations, admin, events. Los esquemas TypeBox de entrada viven en un único módulo compartido `src/server/lib/schemas.ts`; cada slice contiene su dominio, handler y sub-router.
- **Functional Core, Imperative Shell:** reglas de negocio (máquina de estados, validación de rangos, precios) en funciones puras sin DB ni HTTP; Kysely y Hono viven en el borde.
- Errores con formato único `{ "error": { "code", "message" } }` vía `app.onError`; los códigos Postgres (`23P01`, `23505`) se traducen a códigos de negocio (`SLOT_ALREADY_TAKEN`, `RESOURCE_ALREADY_EXISTS`).

### 3.3 Base de Datos (PostgreSQL 16+)
- El **esquema SQL es la única fuente de verdad**; `kysely-codegen` genera `types.generated.ts`. Nunca se duplican tipos a mano.
- Fechas y rangos en **UTC** (`TIMESTAMPTZ` / `TSTZRANGE`); dinero en **céntimos enteros** (PEN).
- Entidades: `users → sessions`, `users → venues (owner_id) → fields → reservations`.
- `reservations.status`: `LOCKED | CONFIRMED | CANCELLED | EXPIRED | BLOCKED_BY_ADMIN` (máquina de estados definida en `docs/DATABASE.md`).

## 4. Flujos Críticos Transversales

### 4.1 Reserva y prevención de double booking
Es el flujo que define el producto; atraviesa las tres capas:

1. **Jugador** toca una hora libre → la isla llama `POST /_api/v1/reservations/lock`.
2. **Dominio puro** (`features/reservations/domain.ts`) valida duración múltiplo de 60 min, no pasado y horizonte máximo.
3. **Transacción Kysely:** expiración perezosa (`UPDATE ... SET status='EXPIRED' WHERE expires_at <= NOW()`) → lectura de precio → `INSERT ... status='LOCKED', expires_at = NOW() + 10 min`.
4. **PostgreSQL garantiza** la exclusividad con el constraint `EXCLUDE USING gist (field_id WITH =, slot WITH &&) WHERE status IN ('LOCKED','CONFIRMED','BLOCKED_BY_ADMIN')`. Un conflicto devuelve `23P01` → la API responde `409 SLOT_ALREADY_TAKEN`.
5. **La isla** marca la celda como ocupada y muestra un mensaje humano: *"Ese horario acaba de ser tomado. Elige otra hora disponible."*
6. Confirmar antes de `expires_at` → `CONFIRMED`; dejar pasar los 10 min → el horario vuelve a estar disponible sin jobs ni Redis.

### 4.2 Tiempo real sin Redis
```text
INSERT/UPDATE en reservations
  → TRIGGER pg_notify('field_availability_changed', ...)
  → listener.ts (UNA conexión pg dedicada por proceso, LISTEN)
  → Hub en memoria (Map<fieldId, Set<SSEWriter>>)
  → GET /_api/v1/events/fields/:fieldId (SSE, evento slot_updated)
  → Islas Preact actualizan la celda vía Signals, sin recargar la página
```
Una sola conexión `LISTEN` sirve a todos los usuarios conectados; los writers se registran y se liberan en `onAbort` para evitar fugas. El stream público emite solo estados, nunca datos personales del jugador.

### 4.3 Autenticación stateful
Token de 32 bytes (`crypto.randomBytes`) en la cookie; en `sessions` se guarda solo el **hash SHA-256** del token. Hashing de contraseñas con `scrypt` nativo (`node:crypto`), cero dependencias nativas pesadas. El middleware `auth.ts` resuelve `sessions JOIN users` y valida `expires_at > NOW()`; `require-role.ts` protege el panel B2B y toda query de admin verifica también **propiedad del recurso** (`WHERE venues.owner_id = user.id`).

## 5. Mapa del Repositorio

| Ruta | Responsabilidad |
| :--- | :--- |
| `src/pages/_api/[...path].ts` | Puente catch-all de Astro hacia Hono (`app.fetch(request)`) |
| `src/server/app.ts` | Ensamblaje de Hono, middlewares globales y exportación de `AppType` |
| `src/server/features/` | Vertical Slices: `auth`, `catalog`, `reservations`, `admin`, `events` |
| `src/server/db/` | Cliente Kysely singleton, `types.generated.ts`, listener `LISTEN/NOTIFY` |
| `src/server/lib/` | `errors.ts`, `schemas.ts` (esquemas TypeBox compartidos), `password.ts`, `session.ts`, `time.ts` (UTC ↔ America/Lima) |
| `src/server/middleware/` | `auth.ts`, `require-role.ts`, `same-origin.ts` |
| `src/pages/` + `src/components/` | Rutas web y componentes Astro estáticos (0 KB de JS) |
| `src/islands/` | Preact + Signals: `CatalogFilters`, `BookingGrid`, `LockCheckoutSheet`, `AuthForm`, `admin/*` |
| `src/styles/global.css` | Tailwind CSS v4 + Design Tokens de `docs/DESIGN.md` |
| `src/layouts/` | `BaseLayout.astro` (público) y `AdminLayout.astro` (panel B2B) |

Rutas web públicas/B2B: `/`, `/canchas/[slug]`, `/login`, `/registro`, `/mis-reservas`, `/panel`, `/panel/canchas` — sin colisiones con el prefijo reservado `/_api/v1/*`.

## 6. Decisiones Registradas (ADR)

Cada decisión se registra con contexto, decisión, consecuencias (incluido su coste) y alternativa descartada. Una decisión nueva entra por aquí; cambiar una exige editarla, no contradecirla en el código.

### D1 — Monolito modular Astro SSR + Hono BFF interno
- **Contexto:** Producto B2B2C temprano, un solo equipo, tráfico móvil de catálogo y reserva.
- **Decisión:** Un único artefacto desplegable. Hono vive como *catch-all route* en `/_api/v1/*` dentro de Astro SSR; las páginas y el BFF comparten proceso y tipos.
- **Consecuencias:** (+) Un deploy, cero red interna, tipado RPC extremo a extremo vía `AppType`, latencia mínima. (−) Escalado todo-o-nada; un despliegue del BFF reinicia el Hub SSE (los clientes se reconectan solos).
- **Descartada:** Backend separado con API pública: exige CORS, versionado público y duplicación de tipos desde el día 1.

### D2 — Anti double booking en PostgreSQL (`tstzrange` + `btree_gist`)
- **Contexto:** El riesgo #1 del negocio es que dos jugadores confirmen el mismo horario; ningún test de aplicación cubre el 100% de las carreras.
- **Decisión:** La garantía de exclusividad es un constraint `EXCLUDE USING gist (field_id WITH =, slot WITH &&) WHERE status IN ('LOCKED','CONFIRMED','BLOCKED_BY_ADMIN')` en `reservations`. El conflicto llega como `23P01` y se traduce a `409 SLOT_ALREADY_TAKEN`.
- **Consecuencias:** (+) Correcto bajo cualquier concurrencia, verificable con Postgres real. (−) Dependemos de la extensión `btree_gist`; los horarios deben ser rangos semi-abiertos `[inicio, fin)`.
- **Descartada:** `SELECT ... FOR UPDATE` o locks en aplicación: el error de carrera se mueve a código y es imposible de probar exhaustivamente.

### D3 — Expiración perezosa en transacción (sin Redis)
- **Contexto:** Los bloqueos `LOCKED` tienen TTL de 10 minutos; liberarlos a tiempo no debe requerir infraestructura extra.
- **Decisión:** Antes de insertar un `LOCKED` para un `field_id`, la misma transacción ejecuta `UPDATE ... SET status='EXPIRED' WHERE field_id = $1 AND status = 'LOCKED' AND expires_at <= NOW()`. No existe cron ni job externo.
- **Consecuencias:** (+) Cero infraestructura adicional; el horario vencido queda libre exactamente cuando alguien intenta tomarlo. (−) Una reserva `LOCKED` vencida sigue ocupando la fila hasta el próximo intento sobre esa cancha; las vistas de disponibilidad también deben aplicar el filtro `expires_at <= NOW()` al leer.
- **Descartada:** Cron programado o TTL cache externo: más piezas desplegables y una fuente extra de fallos.

### D4 — Tiempo real con SSE sobre `LISTEN/NOTIFY` y Hub en memoria
- **Contexto:** La grilla de horarios debe refrescar celdas individuales sin recargar la página.
- **Decisión:** Trigger `pg_notify('field_availability_changed', ...)` en `reservations`; una única conexión `pg.Client` dedicada hace `LISTEN` por proceso; un `Map<fieldId, Set<SSEWriter>>` en memoria reparte por `/_api/v1/events/fields/:fieldId` (SSE, evento `slot_updated`). Los writers se registran al conectar y se liberan en `onAbort`.
- **Consecuencias:** (+) Sin Redis ni WebSockets; un proceso Node sirve a todos los espectadores. (−) El Hub no escala a múltiples instancias sin sticky sessions o Pub/Sub externo (fase 2); el evento es anónimo (solo estados de slot, nunca datos personales).
- **Descartada:** Redis Pub/Sub y WebSockets bidireccionales: infraestructura y complejidad que el MVP no paga.

### D5 — Sesiones stateful en Postgres con cookie `pp_session`
- **Contexto:** Necesitamos revocación inmediata (logout, expiración) y trazabilidad de sesiones por usuario.
- **Decisión:** Token de 32 bytes (`crypto.randomBytes`) en cookie `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, 30 días; en `sessions` solo se persiste su hash SHA-256. El middleware resuelve `sessions JOIN users` con `expires_at > NOW()`.
- **Consecuencias:** (+) Revocación al instante, sin lógica de tokens en cliente. (−) Cada petición autenticada consulta Postgres (aceptable a esta escala); `scrypt` nativo de `node:crypto` para contraseñas, sin dependencias nativas pesadas.
- **Descartada:** JWT sin estado: revocación tardía y gestión de refresh tokens innecesaria aquí.

### D6 — Kysely + `kysely-codegen`: el esquema SQL es la única fuente de verdad
- **Contexto:** Postgres ya garantiza la integridad; el código no debe duplicar ni derivar el esquema.
- **Decisión:** DDL en migraciones SQL; `pnpm run db:codegen` regenera `src/server/db/types.generated.ts`; cada slice usa Kysely directamente. Prohibido crear repositorios genéricos o `BaseService`.
- **Consecuencias:** (+) Tipos siempre sincronizados con el motor; SQL explícito y auditable. (−) Cambios de esquema exigen regenerar tipos (paso explícito en cada sprint que toca la DB).
- **Descartada:** ORM con modelo propio (Prisma, Drizzle, TypeORM): duplica la verdad del esquema y abstrae el SQL que D2/D3 necesitan controlar.

### D7 — Preact Signals solo en islas; resto `.astro` estático
- **Contexto:** Móvil primero; el JS al cliente es el principal coste de rendimiento percibido.
- **Decisión:** Todo componente sin estado reactivo se construye como `.astro` (0 KB de JS). Solo las islas (`CatalogFilters`, `BookingGrid`, `LockCheckoutSheet`, `AuthForm`, `admin/*`) usan Preact + `@preact/signals`, hidratadas con `client:load`/`client:visible`. Astro entrega el HTML inicial con datos ya cargados.
- **Consecuencias:** (+) Primera vista sin pantallas de carga y con JS mínimo. (−) Dos paradigmas en el repo; la regla de decisión es explícita: "¿necesita estado reactivo o eventos complejos? Si no, `.astro`".
- **Descartada:** SPA completa (React/Next-style): JS masivo al cliente y una capa de estado global que este producto no necesita.

### D8 — Dinero en céntimos enteros, fechas en UTC
- **Contexto:** Precios en PEN y horarios en `America/Lima`; los errores de redondeo y zona horaria son silenciosos y caros.
- **Decisión:** Todos los montos son enteros en céntimos (`S/ 120.00` = `12000`, `CHECK >= 0`); todas las fechas y rangos se almacenan en UTC (`TIMESTAMPTZ`/`TSTZRANGE`). La conversión a Lima ocurre solo en el borde (`src/server/lib/time.ts`, `src/lib/format.ts`).
- **Consecuencias:** (+) Sin aritmética de punto flotante en dinero; rangos sin ambigüedad de DST (Lima no aplica DST, pero el boundary de medianoche local a UTC se resuelve en un solo lugar). (−) Todo formateo visible pasa por las utilidades centralizadas; prohibido formatear fechas ad-hoc en slices.
- **Descartada:** `DECIMAL`/strings de moneda o fechas locales en DB: ambigüedad y errores de comparación entre componentes.

## 7. Verificación y Comandos

```bash
pnpm run typecheck      # Astro check + tsc --noEmit
pnpm run db:codegen     # Regenera src/server/db/types.generated.ts desde Postgres
pnpm run test           # Vitest: dominio puro (ms) + integración Postgres (concurrencia lock / expiración)
pnpm run build          # Build de producción Astro SSR
```

Los dos únicos tests de integración obligatorios del MVP cubren los riesgos críticos del negocio: (1) dos `lock` concurrentes sobre el mismo horario → exactamente un `201` y un `409`; (2) un bloqueo vencido libera el horario para un nuevo usuario.

## 8. Documentos de Detalle

| Documento | Cubre |
| :--- | :--- |
| `docs/DATABASE.md` | DDL completo, máquina de estados, trigger `NOTIFY`, expiración perezosa |
| `docs/API.md` | Contrato BFF: endpoints, payloads, catálogo de errores |
| `docs/BACKEND.md` | Estructura de slices, montaje de Hono, sesiones, testing |
| `docs/FRONTEND.md` | Rutas, islas, patrón de hidratación y SSE en el cliente |
| `docs/DESIGN.md` | Tokens visuales, secciones por página, navegación móvil |
