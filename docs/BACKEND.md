# Pichanga Point — Especificación del Backend (Pichanga API)

## 1. Principios de Diseño
* **Un solo artefacto desplegable:** El backend no es un microservicio separado; es una aplicación **Hono** montada como *catch-all route* dentro de **Astro SSR** en `/_api/v1/*`.
* **Vertical Slice Architecture:** El código se organiza por casos de uso (`features/`), no por capas técnicas horizontales (`controllers/`, `services/`, `repositories/`). Cada *slice* contiene todo lo necesario para funcionar.
* **Functional Core, Imperative Shell:**
  * Las reglas de negocio (validación de horarios, cálculo de tarifas, transiciones de estado) son **funciones puras** sin dependencias de base de datos ni HTTP.
  * Kysely, HTTP (Hono) y el envío de eventos viven en el borde del *slice*.
* **Database-First Typing:** `kysely-codegen` genera los tipos desde PostgreSQL. Nunca se duplican interfaces de tablas a mano.

---

## 2. Stack del Backend
* **Runtime:** Node.js 22+ (o Bun).
* **Router / BFF:** `hono` + `@hono/typebox-validator` + `hono/cookie`.
* **Validación:** `@sinclair/typebox`.
* **Base de Datos:** `kysely` + `pg` (pool para queries) + `pg` (cliente dedicado para `LISTEN`).
* **Seguridad / Hashing:** `node:crypto` (`scrypt` nativo para contraseñas y `randomBytes`/`sha256` para tokens de sesión, cero dependencias nativas pesadas).

---

## 3. Estructura de Carpetas

```text
src/
├── pages/
│   └── _api/
│       └── [...path].ts            # Punto de entrada de Astro que delega a Hono
├── server/
│   ├── app.ts                      # Ensamblaje de Hono, middlewares globales y exportación de AppType (RPC)
│   ├── db/
│   │   ├── client.ts               # Instancia singleton de Kysely + pg.Pool
│   │   ├── types.generated.ts      # Generado automáticamente por kysely-codegen
│   │   └── listener.ts             # Cliente pg dedicado para LISTEN/NOTIFY -> SSE Hub
│   ├── lib/
│   │   ├── errors.ts               # Clases de error de dominio y mapeador de códigos Postgres
│   │   ├── schemas.ts              # Esquemas TypeBox compartidos de todos los endpoints
│   │   ├── password.ts             # Hash y verificación con scrypt
│   │   ├── session.ts              # Creación, lectura y revocación de cookies pp_session
│   │   └── time.ts                 # Utilidades UTC <-> America/Lima y formato tstzrange
│   ├── middleware/
│   │   ├── auth.ts                 # Valida cookie pp_session e inyecta c.get('user')
│   │   ├── require-role.ts         # Guard para VENUE_ADMIN / SUPER_ADMIN
│   │   └── same-origin.ts          # Protección CSRF / Same-Origin para mutaciones
│   └── features/                   # Vertical Slices
│       ├── auth/
│       │   ├── register.ts
│       │   ├── login.ts
│       │   ├── logout.ts
│       │   ├── me.ts
│       │   └── index.ts            # Sub-router Hono de /auth
│       ├── catalog/
│       │   ├── list-venues.ts
│       │   ├── get-venue.ts
│       │   ├── get-availability.ts
│       │   └── index.ts
│       ├── reservations/
│       │   ├── domain.ts           # Functional Core: máquina de estados y reglas de horario
│       │   ├── lock-slot.ts
│       │   ├── confirm-reservation.ts
│       │   ├── cancel-reservation.ts
│       │   ├── my-reservations.ts
│       │   └── index.ts
│       ├── admin/
│       │   ├── get-schedule.ts
│       │   ├── block-slot.ts
│       │   ├── update-pricing.ts
│       │   ├── update-status.ts
│       │   └── index.ts
│       └── events/
│           └── field-stream.ts     # Endpoint SSE conectado a listener.ts
```

### Contrato del middleware `same-origin` (D5)

`src/server/middleware/same-origin.ts` protege las mutaciones contra CSRF:

* **Métodos protegidos:** `POST`, `PUT`, `PATCH` y `DELETE`. Los métodos seguros `GET`, `HEAD` y `OPTIONS` pasan sin validación.
* **Origen esperado:** se resuelve en este orden: `APP_ORIGIN` (si está definido y no vacío), `X-Forwarded-Proto` + `X-Forwarded-Host` (detrás de proxy reverso) y, como fallback, `new URL(c.req.url).origin`.
* **Validación:** la cabecera `Origin` es obligatoria y debe ser igual al origen esperado. Si falta, es `null` o es cruzado, se responde `403 FORBIDDEN` con el cuerpo estándar de `docs/API.md` §2 y **sin ejecutar el handler**.

---

## 4. Montaje de Hono dentro de Astro SSR

En `src/pages/_api/[...path].ts`, Astro delega cualquier método HTTP hacia la instancia de Hono:

```ts
import type { APIRoute } from 'astro';
import { app } from '../../server/app';

export const ALL: APIRoute = ({ request }) => app.fetch(request);
```

En `src/server/app.ts`, se encadenan las rutas para exportar `AppType` y habilitar **Hono RPC** en el frontend:

```ts
import { Hono } from 'hono';
import { authRoutes } from './features/auth';
import { catalogRoutes } from './features/catalog';
import { reservationRoutes } from './features/reservations';
import { adminRoutes } from './features/admin';
import { eventRoutes } from './features/events/field-stream';
import { errorHandler } from './lib/errors';

const routes = new Hono()
  .basePath('/_api/v1')
  .onError(errorHandler)
  .route('/auth', authRoutes)
  .route('/catalog', catalogRoutes)
  .route('/reservations', reservationRoutes)
  .route('/admin', adminRoutes)
  .route('/events', eventRoutes);

export const app = routes;
export type AppType = typeof routes;
```

---

## 5. Flujos Críticos de Implementación

### A. Autenticación y Sesiones Stateful
1. Al hacer `login` o `register`, se genera un token aleatorio de 32 bytes (`crypto.randomBytes(32).toString('hex')`).
2. En la tabla `sessions` se guarda únicamente el **hash SHA-256** del token, nunca el token en texto plano.
3. Al navegador se le envía el token original en la cookie `pp_session` con flags: `HttpOnly`, `Secure` (siempre presente, también en local y tests — D2), `SameSite=Lax`, `Path=/`, `Max-Age=2592000` (30 días). Al limpiar la cookie (`logout`) se envía `pp_session=` vacío con `Max-Age=0`.
4. La fila de `sessions` fija `expires_at = NOW() + 30 días`, alineado con el `Max-Age=2592000` de la cookie (D3).
5. El middleware `auth.ts` hashea la cookie entrante, consulta `sessions JOIN users` verificando `expires_at > NOW()`, y adjunta el usuario al contexto de Hono.

### B. Bloqueo Atómico (`lock-slot.ts`) y Manejo de Concurrencia
1. **Validación de entrada (TypeBox):** Verifica UUID válido y formato ISO-8601 en `startAt` y `endAt`.
2. **Functional Core (`domain.ts`):** Valida que la duración sea múltiplo de 60 minutos, que no esté en el pasado y que no supere el horizonte máximo de reserva (ej. 14 días).
3. **Transacción Kysely (`db.transaction().execute(...)`):**
   * Ejecuta el `UPDATE` de **expiración perezosa** para limpiar `LOCKED` vencidos de ese `field_id`.
   * Consulta `fields` para obtener `default_hourly_price_cents` e `is_price_verified`.
   * Ejecuta el `INSERT` en `reservations` con `status = 'LOCKED'` y `expires_at = NOW() + interval '10 minutes'`.
4. **Traducción de errores:** Si Postgres devuelve código `23P01` (`exclusion_violation`), `errors.ts` responde `409 Conflict` con `code: 'SLOT_ALREADY_TAKEN'`.

### C. Hub de Tiempo Real (`listener.ts` + SSE)
* Se mantiene **una única conexión dedicada** (`pg.Client`) ejecutando `LISTEN field_availability_changed` para todo el proceso del servidor (no una conexión por usuario).
* En memoria vive un `Map<string, Set<SSEWriter>>` indexado por `fieldId`.
* Cuando llega una notificación de Postgres, el Hub busca los suscriptores de ese `fieldId` y escribe el evento `slot_updated`.
* Cuando el cliente cierra la pestaña (`stream.onAbort`), se elimina su writer del `Set` para evitar fugas de memoria.

---

## 6. Manejo Global de Errores (`lib/errors.ts`)

Todos los errores pasan por `app.onError(errorHandler)` y garantizan el formato del contrato API:

* `AppError` (errores de negocio controlados: `LOCK_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`) $\rightarrow$ devuelve su HTTP status y código.
* Errores de validación de TypeBox $\rightarrow$ `400 VALIDATION_ERROR`.
* Errores nativos de PostgreSQL:
  * `23P01` (Exclusion violation) $\rightarrow$ `409 SLOT_ALREADY_TAKEN`.
  * `23505` (Unique violation, ej. email duplicado) $\rightarrow$ `409 RESOURCE_ALREADY_EXISTS`.
* Cualquier otro error no controlado $\rightarrow$ log interno estructurado (sin filtrar stack traces al cliente) y respuesta `500 INTERNAL_SERVER_ERROR`.

---

## 7. Estrategia de Testing (MVP)
* **Unit Tests (Vitest):** Obligatorios para `domain.ts` (máquina de estados, validación de rangos horarios, cálculo de precios). Corren en milisegundos sin base de datos.
* **Integration Tests (Vitest + Postgres en Docker):** Enfocados únicamente en los 2 riesgos críticos del negocio:
  1. Dos llamadas concurrentes (`Promise.all`) a `lock-slot` sobre el mismo horario $\rightarrow$ exactamente una responde `201` y la otra `409`.
  2. Un bloqueo vencido (`expires_at < NOW()`) permite que un nuevo usuario reserve ese mismo horario gracias a la expiración perezosa.

---

## 8. Reglas de Desarrollo para Agentes de IA
1. **No crear abstracciones prematuras:** Prohibido crear repositorios genéricos o clases `BaseService`. Cada *slice* usa Kysely directamente.
2. **Contrato primero:** Ningún endpoint cambia su payload sin actualizar primero su esquema TypeBox y `docs/API.md`.
3. **Autorización explícita:** Todo endpoint bajo `/_api/v1/admin/*` debe verificar tanto el rol `VENUE_ADMIN` como la propiedad del `venue_id` en la query SQL (`WHERE venues.owner_id = user.id`).