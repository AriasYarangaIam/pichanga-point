-- Pichanga Point — esquema inicial.
-- Fuente de verdad: docs/DATABASE.md §3 (DDL) y §5 (trigger NOTIFY).
-- Idempotente por contrato (SPRINTS.md §4 S0): debe poder aplicarse dos veces sin error.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Tipos enumerados (docs/DATABASE.md §3)
DO $$
BEGIN
  CREATE TYPE user_role AS ENUM ('PLAYER', 'VENUE_ADMIN', 'SUPER_ADMIN');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE sport_type AS ENUM (
    'FUTBOL_5',
    'FUTBOL_7',
    'FUTBOL_11',
    'VOLEY',
    'BASQUET',
    'PADEL'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE reservation_status AS ENUM (
    'LOCKED',
    'CONFIRMED',
    'CANCELLED',
    'EXPIRED',
    'BLOCKED_BY_ADMIN'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

-- 1. Usuarios (Jugadores y Administradores)
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  phone         TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'PLAYER',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Sesiones (Autenticación stateful con cookies HttpOnly)
CREATE TABLE IF NOT EXISTS sessions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- 3. Complejos Deportivos
CREATE TABLE IF NOT EXISTS venues (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  district      TEXT NOT NULL,
  address       TEXT NOT NULL,
  latitude      DOUBLE PRECISION,
  longitude     DOUBLE PRECISION,
  contact_phone TEXT,
  is_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_venues_district ON venues(district);

-- 4. Canchas / Espacios dentro de un Complejo
CREATE TABLE IF NOT EXISTS fields (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id                    UUID NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name                        TEXT NOT NULL,
  sport_type                  sport_type NOT NULL DEFAULT 'FUTBOL_7',
  default_hourly_price_cents  INTEGER NOT NULL CHECK (default_hourly_price_cents >= 0),
  is_price_verified           BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fields_venue_id ON fields(venue_id);

-- 5. Reservas y Bloqueos
CREATE TABLE IF NOT EXISTS reservations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id             UUID NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  slot                 TSTZRANGE NOT NULL,
  status               reservation_status NOT NULL DEFAULT 'LOCKED',
  price_cents          INTEGER NOT NULL CHECK (price_cents >= 0),
  is_referential_price BOOLEAN NOT NULL DEFAULT TRUE,
  guest_name           TEXT,
  guest_phone          TEXT,
  notes                TEXT,
  expires_at           TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_slot_valid CHECK (NOT isempty(slot) AND lower_inc(slot) AND NOT upper_inc(slot)),
  CONSTRAINT chk_lock_has_expiry CHECK (status != 'LOCKED' OR expires_at IS NOT NULL),

  CONSTRAINT no_overlapping_active_reservations
    EXCLUDE USING gist (
      field_id WITH =,
      slot WITH &&
    )
    WHERE (status IN ('LOCKED', 'CONFIRMED', 'BLOCKED_BY_ADMIN'))
);

CREATE INDEX IF NOT EXISTS idx_reservations_field_status ON reservations(field_id, status);
CREATE INDEX IF NOT EXISTS idx_reservations_user_id ON reservations(user_id);
CREATE INDEX IF NOT EXISTS idx_reservations_expires_at ON reservations(expires_at)
  WHERE status = 'LOCKED';

-- 6. Eventos en tiempo real (docs/DATABASE.md §5)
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

DROP TRIGGER IF EXISTS trg_reservations_notify ON reservations;

CREATE TRIGGER trg_reservations_notify
AFTER INSERT OR UPDATE OF status ON reservations
FOR EACH ROW
EXECUTE FUNCTION notify_field_availability();
