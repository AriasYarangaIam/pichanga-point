# Pichanga Point — Especificación de Base de Datos

## 1. Decisiones Técnicas Base
* **Motor:** PostgreSQL 16+
* **Acceso a datos:** Kysely + `kysely-codegen` (el esquema SQL es la única fuente de verdad).
* **Extensiones requeridas:**
  * `pgcrypto` (o generación de UUIDv7 en aplicación) para identificadores únicos.
  * `btree_gist` para el *Exclusion Constraint* que impide el *double booking* a nivel de motor.
* **Convenciones:**
  * Todas las fechas y rangos horarios se almacenan en **UTC** (`TIMESTAMPTZ` / `TSTZRANGE`).
  * Todos los montos monetarios se almacenan en **céntimos (enteros)** en moneda local (`PEN`) para evitar errores de redondeo (ej. `S/ 120.00` = `12000`).

---

## 2. Diagrama Entidad-Relación (Resumen)

```text
users (1) ────────< (N) sessions
users (1) ────────< (N) venues          (owner_id, nullable en catálogo precargado)
venues (1) ───────< (N) fields
fields (1) ───────< (N) reservations
users (1) ────────< (N) reservations    (jugador o admin que bloquea)
```

---

## 3. Esquema Físico (DDL)

```sql
-- Extensiones necesarias
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Tipos enumerados
CREATE TYPE user_role AS ENUM ('PLAYER', 'VENUE_ADMIN', 'SUPER_ADMIN');

CREATE TYPE sport_type AS ENUM (
  'FUTBOL_5',
  'FUTBOL_7',
  'FUTBOL_11',
  'VOLEY',
  'BASQUET',
  'PADEL'
);

CREATE TYPE reservation_status AS ENUM (
  'LOCKED',            -- Bloqueo temporal (TTL ~10 min) mientras el jugador confirma
  'CONFIRMED',         -- Reserva confirmada
  'CANCELLED',         -- Cancelada por el jugador o administrador
  'EXPIRED',           -- El bloqueo temporal venció sin confirmarse
  'BLOCKED_BY_ADMIN'   -- Bloqueo manual del dueño (mantenimiento o reserva por WhatsApp)
);

-- 1. Usuarios (Jugadores y Administradores)
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  phone         TEXT NOT NULL, -- Clave en Perú para coordinación rápida / Yape
  role          user_role NOT NULL DEFAULT 'PLAYER',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Sesiones (Autenticación stateful con cookies HttpOnly)
CREATE TABLE sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  expires_at    TIMESTAMPTZ NOT NULL,
  ip_address    TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

-- 3. Complejos Deportivos (Privados en MVP, preparados para Municipales en Fase 2)
CREATE TABLE venues (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID REFERENCES users(id) ON DELETE SET NULL, -- NULL si es catálogo precargado
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE, -- Para rutas web limpias: /canchas/complejo-san-borja
  district      TEXT NOT NULL,        -- Distrito / Comuna
  address       TEXT NOT NULL,
  latitude      DOUBLE PRECISION,
  longitude     DOUBLE PRECISION,
  contact_phone TEXT,
  is_verified   BOOLEAN NOT NULL DEFAULT FALSE, -- FALSE = data referencial del MVP
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_venues_district ON venues(district);

-- 4. Canchas / Espacios dentro de un Complejo
CREATE TABLE fields (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id                  UUID NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name                      TEXT NOT NULL, -- Ej: "Cancha 1 - Grass Sintético"
  sport_type                sport_type NOT NULL DEFAULT 'FUTBOL_7',
  default_hourly_price_cents INTEGER NOT NULL CHECK (default_hourly_price_cents >= 0),
  is_price_verified         BOOLEAN NOT NULL DEFAULT FALSE, -- FALSE = precio por defecto
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_fields_venue_id ON fields(venue_id);

-- 5. Reservas y Bloqueos
CREATE TABLE reservations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id             UUID NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  slot                 TSTZRANGE NOT NULL, -- Ej: '[2026-12-21 20:00-05, 2026-12-21 21:00-05)'
  status               reservation_status NOT NULL DEFAULT 'LOCKED',
  price_cents          INTEGER NOT NULL CHECK (price_cents >= 0),
  is_referential_price BOOLEAN NOT NULL DEFAULT TRUE,
  guest_name           TEXT, -- Opcional: usado cuando el admin registra una reserva de WhatsApp
  guest_phone          TEXT, -- Opcional: teléfono del cliente externo
  notes                TEXT,
  expires_at           TIMESTAMPTZ, -- Obligatorio solo cuando status = 'LOCKED'
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Validación de integridad del rango
  CONSTRAINT chk_slot_valid CHECK (NOT isempty(slot) AND lower_inc(slot) AND NOT upper_inc(slot)),
  CONSTRAINT chk_lock_has_expiry CHECK (status != 'LOCKED' OR expires_at IS NOT NULL),

  -- GARANTÍA ANTI DOUBLE-BOOKING A NIVEL DE MOTOR
  CONSTRAINT no_overlapping_active_reservations
    EXCLUDE USING gist (
      field_id WITH =,
      slot WITH &&
    )
    WHERE (status IN ('LOCKED', 'CONFIRMED', 'BLOCKED_BY_ADMIN'))
);

CREATE INDEX idx_reservations_field_status ON reservations(field_id, status);
CREATE INDEX idx_reservations_user_id ON reservations(user_id);
CREATE INDEX idx_reservations_expires_at ON reservations(expires_at) WHERE status = 'LOCKED';
```

---

## 4. Máquina de Estados y Reglas de Concurrencia

### Transiciones válidas
* `LOCKED` $\rightarrow$ `CONFIRMED` (el jugador confirma su reserva antes de `expires_at`).
* `LOCKED` $\rightarrow$ `EXPIRED` (vence el tiempo límite sin confirmación).
* `LOCKED` $\rightarrow$ `CANCELLED` (el jugador abandona manualmente el flujo).
* `CONFIRMED` $\rightarrow$ `CANCELLED` (cancelación por jugador o administrador).
* `BLOCKED_BY_ADMIN` $\rightarrow$ `CANCELLED` (el administrador libera el horario).

### Patrón de Expiración Perezosa (Sin Redis)
Antes de insertar un nuevo registro `LOCKED` para un `field_id`, la transacción de Kysely **siempre** ejecuta:

```sql
UPDATE reservations
SET status = 'EXPIRED', updated_at = NOW()
WHERE field_id = $1
  AND status = 'LOCKED'
  AND expires_at <= NOW();
```

Inmediatamente después intenta el `INSERT`. Si otro usuario ocupó el mismo rango en el mismo milisegundo, PostgreSQL lanza el error `23P01` (`exclusion_violation`), que la API traduce a HTTP `409 Conflict`.

---

## 5. Eventos en Tiempo Real (`LISTEN / NOTIFY`)

Para actualizar el calendario del jugador y del administrador vía SSE sin levantar Redis:

```sql
CREATE OR REPLACE FUNCTION notify_field_availability()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM pg_notify(
    'field_availability_changed',
    json_build_object(
      'field_id', COALESCE(NEW.field_id, OLD.field_id),
      'reservation_id', COALESCE(NEW.id, OLD.id),
      'status', COALESCE(NEW.status, OLD.status)
    )::text
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_reservations_notify
AFTER INSERT OR UPDATE OF status ON reservations
FOR EACH ROW
EXECUTE FUNCTION notify_field_availability();
```