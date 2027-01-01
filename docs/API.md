# Pichanga API — Contrato Interno (BFF)

## 1. Arquitectura de Exposición y Seguridad
**Pichanga API** no es una API pública de terceros; funciona como un **Backend-for-Frontend (BFF)** montado internamente dentro de **Astro SSR** usando **Hono + TypeBox**.

* **Prefijo interno reservado:** `/_api/v1/*`
  * Al usar `/_api/v1`, las rutas públicas del navegador (`/canchas`, `/reservas`, `/distritos`, `/panel`, `/login`) quedan 100% limpias y sin colisiones.
* **Política de acceso:**
  * **Sin CORS abierto:** Solo acepta peticiones del mismo origen (*Same-Origin*).
  * **Autenticación:** Cookie de sesión `pp_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`).
  * **Consumo desde Frontend:** Mediante **Hono RPC** (cliente tipado en tiempo de compilación) y validación de esquemas con **TypeBox**.

---

## 2. Convenciones de Respuesta y Errores

### Respuesta Exitosa
```json
{
  "data": { ... }
}
```

### Respuesta de Error Estándar
```json
{
  "error": {
    "code": "SLOT_ALREADY_TAKEN",
    "message": "El horario seleccionado acaba de ser reservado por otro jugador."
  }
}
```

### Catálogo de Códigos de Error
| HTTP | `error.code` | Significado |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | El payload no cumple el esquema TypeBox. |
| `401` | `UNAUTHORIZED` | Sesión inexistente o expirada. |
| `403` | `FORBIDDEN` | El usuario no tiene rol (`VENUE_ADMIN`) o no es dueño del recurso. |
| `404` | `NOT_FOUND` | Recurso (cancha, complejo o reserva) no encontrado. |
| `409` | `SLOT_ALREADY_TAKEN` | Conflicto de horario detectado por Postgres (`23P01`). |
| `409` | `RESOURCE_ALREADY_EXISTS` | Ya existe un recurso con los mismos datos (violación `23505`, ej. email duplicado). |
| `409` | `INVALID_STATE_TRANSITION` | La transición de estado solicitada no existe en la máquina de estados de `reservations` (`docs/DATABASE.md` §4). |
| `410` | `LOCK_EXPIRED` | El bloqueo temporal de 10 minutos venció antes de confirmar. |
| `500` | `INTERNAL_SERVER_ERROR` | Error no controlado. El cuerpo nunca incluye stack trace ni detalles internos. |

Un error de negocio (`AppError`) responde siempre el HTTP de su código con el cuerpo estándar: exactamente las claves `error`, `code` y `message`, sin campos adicionales.

---

## 3. Endpoints por Vertical Slice

### A. Autenticación (`/_api/v1/auth`)

#### `POST /_api/v1/auth/register`
Registra un nuevo jugador (o administrador en flujo de onboarding).
* **Auth:** Pública
* **Body:**
  ```json
  {
    "fullName": "Carlos Mendoza",
    "email": "carlos@ejemplo.com",
    "phone": "+51987654321",
    "password": "********"
  }
  ```
  Todos los campos son obligatorios: `fullName` y `phone` texto no vacío, `email` con formato de email válido y `password` de mínimo 8 caracteres.
* **Email normalizado (D1):** `register` aplica `trim().toLowerCase()` al email antes de persistirlo y antes de evaluar el `UNIQUE` de `users.email`; el perfil devuelto usa el email normalizado y un duplicado (sin distinguir mayúsculas) responde `409 RESOURCE_ALREADY_EXISTS` (`23505`).
* **Respuesta `201 Created`:** Establece cookie `pp_session` y retorna perfil básico (`id`, `fullName`, `email`, `phone`, `role`).

#### `POST /_api/v1/auth/login`
Inicia sesión y genera una nueva entrada en `sessions`.
* **Auth:** Pública
* **Body:** `{ "email": "carlos@ejemplo.com", "password": "********" }`
* Ambos campos son obligatorios: `email` con formato de email válido y `password` no vacío.
* **Email normalizado (D1):** `login` aplica `trim().toLowerCase()` al email antes de buscar al usuario, por lo que acepta cualquier capitalización del mismo correo.
* **Credenciales inválidas (D6):** contraseña incorrecta y email inexistente devuelven exactamente la misma respuesta `401 UNAUTHORIZED` (mismo `code` y mismo `message`), sin crear sesión ni revelar si el email existe.
* **Respuesta `200 OK`:** Establece cookie `pp_session` y retorna perfil del usuario.

#### `POST /_api/v1/auth/logout`
Invalida la sesión actual en PostgreSQL y limpia la cookie.
* **Auth:** Requerida (`PLAYER` | `VENUE_ADMIN`)
* **Respuesta `204 No Content`**

#### `GET /_api/v1/auth/me`
Devuelve el usuario autenticado actual para hidratar el estado de la interfaz.
* **Auth:** Requerida
* **Respuesta `200 OK`:** `{ "data": { "id": "...", "fullName": "...", "role": "PLAYER" } }`

---

### B. Catálogo y Disponibilidad (`/_api/v1/catalog`)

#### `GET /_api/v1/catalog/venues`
Lista complejos deportivos con filtros opcionales.
* **Auth:** Pública
* **Query Params:** `?district=Miraflores&sport=FUTBOL_7&q=nombre`
* **Respuesta `200 OK`:** Lista de complejos con sus canchas, `isVerified` y precio mínimo referencial/verificado.

#### `GET /_api/v1/catalog/venues/:slug`
Obtiene el detalle completo de un complejo y sus canchas activas.
* **Auth:** Pública
* **Respuesta `200 OK`:** Datos del complejo + arreglo de `fields`.

#### `GET /_api/v1/catalog/fields/:fieldId/availability`
Devuelve los bloques ocupados de una cancha para una fecha específica.
* **Auth:** Pública
* **Query Params:** `?date=2026-12-21` (en zona horaria `America/Lima`).
* **Respuesta `200 OK`:**
  ```json
  {
    "data": {
      "fieldId": "uuid",
      "date": "2026-12-21",
      "hourlyPriceCents": 12000,
      "isPriceVerified": false,
      "occupiedSlots": [
        {
          "startAt": "2026-12-22T01:00:00Z",
          "endAt": "2026-12-22T02:00:00Z",
          "status": "CONFIRMED"
        }
      ]
    }
  }
  ```
*(Nota de privacidad: Este endpoint público nunca expone el nombre ni el teléfono de quien reservó).*

---

### C. Reservas — Flujo del Jugador (`/_api/v1/reservations`)

#### `POST /_api/v1/reservations/lock`
Crea un bloqueo temporal (`LOCKED`) por 10 minutos sobre un horario.
* **Auth:** Requerida (`PLAYER` | `VENUE_ADMIN`)
* **Body:**
  ```json
  {
    "fieldId": "uuid",
    "startAt": "2026-12-22T01:00:00Z",
    "endAt": "2026-12-22T02:00:00Z"
  }
  ```
* **Respuesta `201 Created`:** Retorna `reservationId`, `status: "LOCKED"`, `priceCents`, `isReferentialPrice` y `expiresAt`.
* **Errores posibles:** `409 SLOT_ALREADY_TAKEN`.

#### `POST /_api/v1/reservations/:id/confirm`
Confirma una reserva que se encuentra en estado `LOCKED` y pertenece al usuario autenticado.
* **Auth:** Requerida (dueño de la reserva)
* **Body (opcional en MVP):** `{ "notes": "Llegamos 10 min antes" }`
* **Respuesta `200 OK`:** Reserva actualizada a `CONFIRMED`.
* **Errores posibles:** `410 LOCK_EXPIRED`.

#### `POST /_api/v1/reservations/:id/cancel`
Cancela una reserva propia (`LOCKED` o `CONFIRMED`).
* **Auth:** Requerida (dueño de la reserva)
* **Respuesta `200 OK`:** Reserva actualizada a `CANCELLED`.

#### `GET /_api/v1/reservations/my`
Historial y próximas reservas del jugador autenticado.
* **Auth:** Requerida
* **Respuesta `200 OK`:** Lista de reservas con nombre del complejo, cancha, horario y estado.

---

### D. Panel B2B — Administrador del Complejo (`/_api/v1/admin`)

#### `GET /_api/v1/admin/venues/:venueId/schedule`
Agenda detallada del complejo para una fecha. A diferencia del endpoint público, **sí incluye los datos del reservador** para que el administrador sepa quién reservó y pueda coordinar o atender otras solicitudes.
* **Auth:** Requerida (`VENUE_ADMIN`, propietario del `venueId`)
* **Query Params:** `?date=2026-12-21`
* **Respuesta `200 OK`:**
  ```json
  {
    "data": [
      {
        "reservationId": "uuid",
        "fieldId": "uuid",
        "fieldName": "Cancha 1",
        "startAt": "2026-12-22T01:00:00Z",
        "endAt": "2026-12-22T02:00:00Z",
        "status": "CONFIRMED",
        "priceCents": 12000,
        "bookedBy": {
          "fullName": "Carlos Mendoza",
          "phone": "+51987654321",
          "isManualGuest": false
        },
        "notes": "Llegamos 10 min antes"
      }
    ]
  }
  ```

#### `POST /_api/v1/admin/fields/:fieldId/block`
Permite al administrador bloquear un horario manualmente (ej. alguien reservó por WhatsApp o mantenimiento).
* **Auth:** Requerida (`VENUE_ADMIN`)
* **Body:**
  ```json
  {
    "startAt": "2026-12-22T02:00:00Z",
    "endAt": "2026-12-22T03:00:00Z",
    "guestName": "Juan Pérez (WhatsApp)",
    "guestPhone": "+51912345678",
    "notes": "Adelantó S/ 50 por Yape"
  }
  ```
  `startAt` y `endAt` en ISO-8601 y `guestName` (no vacío) son obligatorios; `guestPhone` y `notes` son opcionales (`docs/DATABASE.md` §3 los declara nullable).
* **Respuesta `201 Created`:** Registro creado en estado `BLOCKED_BY_ADMIN`.

#### `PATCH /_api/v1/admin/fields/:fieldId/pricing`
Actualiza la tarifa por hora de una cancha y la marca automáticamente como verificada (`is_price_verified = true`).
* **Auth:** Requerida (`VENUE_ADMIN`)
* **Body:** `{ "hourlyPriceCents": 14000 }`
* **Respuesta `200 OK`:** Cancha actualizada.

#### `PATCH /_api/v1/admin/reservations/:id/status`
Permite al administrador cancelar una reserva o liberar un bloqueo manual.
* **Auth:** Requerida (`VENUE_ADMIN`)
* **Body:** `{ "status": "CANCELLED", "notes": "Cliente reprogramó" }`
* `status` es obligatorio y solo admite el valor `"CANCELLED"` (cancelar una reserva o liberar un bloqueo manual); `notes` es opcional.
* **Respuesta `200 OK`:** Reserva actualizada.

---

### E. Tiempo Real — Server-Sent Events (`/_api/v1/events`)

#### `GET /_api/v1/events/fields/:fieldId`
Abre un stream SSE unidireccional (`Content-Type: text/event-stream`) alimentado por `LISTEN field_availability_changed` de PostgreSQL.
* **Auth:** Pública (solo emite eventos anónimos de cambio de estado para refrescar la grilla en Preact Signals).
* **Evento emitido:**
  ```text
  event: slot_updated
  data: {"fieldId":"uuid","reservationId":"uuid","status":"LOCKED"}
  ```