/**
 * Sprint 0 — Fundamentos e infraestructura (SPRINTS.md §4 S0).
 *
 * Contrato cubierto, citado por test:
 *  - `docs/DATABASE.md` §3 (DDL): el esquema aplica limpio dos veces (idempotencia).
 *  - `docs/DATABASE.md` §3 (constraint `no_overlapping_active_reservations`):
 *    dos rangos solapados en la misma cancha con estados activos -> `23P01`.
 *  - `docs/DATABASE.md` §3 (constraint `chk_lock_has_expiry`):
 *    `LOCKED` sin `expires_at` es inválido.
 *  - `docs/DATABASE.md` §5 (trigger `trg_reservations_notify`):
 *    INSERT y UPDATE de `status` sobre `reservations` emiten `pg_notify`
 *    en el canal `field_availability_changed` con `field_id` y `status`.
 *
 * SPRINTS.md §2.5: los códigos `23P01`/`23514` y los `pg_notify` se prueban
 * contra PostgreSQL 16 real; nunca se mockean.
 */
import { Client } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { applyMigrations, resolveDatabaseUrl } from '../../../src/server/db/migrate.ts';

const VENUE_ID = '00000000-0000-4000-8000-000000000001';
const FIELD_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_FIELD_ID = '00000000-0000-4000-8000-000000000003';
const USER_ID = '00000000-0000-4000-8000-000000000004';
const SECOND_USER_ID = '00000000-0000-4000-8000-000000000005';

const databaseUrl = resolveDatabaseUrl();
let client: Client;

type PgError = Error & { code?: string; constraint?: string };

function asPgError(error: unknown): PgError {
  if (error instanceof Error) return error as PgError;
  throw new Error(`Se esperaba un Error de pg, se recibió: ${String(error)}`);
}

async function seedVenueAndFields(): Promise<void> {
  await client.query(
    `INSERT INTO users (id, email, password_hash, full_name, phone)
     VALUES ($1, 'jugador1@ejemplo.com', 'hash', 'Jugador Uno', '+51987654321'),
            ($2, 'jugador2@ejemplo.com', 'hash', 'Jugador Dos', '+51987654322')`,
    [USER_ID, SECOND_USER_ID],
  );
  await client.query(
    `INSERT INTO venues (id, name, slug, district, address)
     VALUES ($1, 'Complejo San Borja', 'complejo-san-borja', 'San Borja', 'Av. Aviación 100')`,
    [VENUE_ID],
  );
  await client.query(
    `INSERT INTO fields (id, venue_id, name, sport_type, default_hourly_price_cents)
     VALUES ($1, $3, 'Cancha 1', 'FUTBOL_7', 12000),
            ($2, $3, 'Cancha 2', 'FUTBOL_7', 12000)`,
    [FIELD_ID, OTHER_FIELD_ID, VENUE_ID],
  );
}

async function insertReservation(options: {
  fieldId?: string;
  userId?: string;
  startAt: string;
  endAt: string;
  status: string;
  expiresAt?: string | null;
}): Promise<string> {
  const {
    fieldId = FIELD_ID,
    userId = USER_ID,
    startAt,
    endAt,
    status,
    expiresAt = null,
  } = options;
  const result = await client.query<{ id: string }>(
    `INSERT INTO reservations (field_id, user_id, slot, status, price_cents, expires_at)
     VALUES ($1, $2, tstzrange($3::timestamptz, $4::timestamptz, '[)'), $5, 12000, $6)
     RETURNING id`,
    [fieldId, userId, startAt, endAt, status, expiresAt],
  );
  const row = result.rows[0];
  if (!row) throw new Error('El INSERT de reservations no devolvió id');
  return row.id;
}

function waitForNotification(
  received: Array<Record<string, unknown>>,
  predicate: (payload: Record<string, unknown>) => boolean,
  timeoutMs = 5_000,
): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tick = (): void => {
      const match = received.find(predicate);
      if (match) {
        resolve(match);
        return;
      }
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error(`No llegó la notificación esperada en ${timeoutMs} ms`));
        return;
      }
      setTimeout(tick, 25);
    };
    tick();
  });
}

beforeAll(async () => {
  client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const current = await client.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = current.rows[0]?.db ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Este test solo puede ejecutarse sobre una base *_test (actual: ${dbName})`);
  }
  await client.query('DROP SCHEMA IF EXISTS public CASCADE');
  await client.query('CREATE SCHEMA public');
  await applyMigrations(client);
  await seedVenueAndFields();
}, 60_000);

afterEach(async () => {
  await client.query('TRUNCATE reservations CASCADE');
});

afterAll(async () => {
  await client.end();
});

describe('docs/DATABASE.md §3 — migraciones', () => {
  it('el esquema aplica limpio dos veces (idempotencia)', async () => {
    await expect(applyMigrations(client)).resolves.toBeUndefined();

    const tables = await client.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const tableNames = tables.rows.map((row) => row.table_name).sort();
    expect(tableNames).toEqual(
      ['fields', 'reservations', 'sessions', 'users', 'venues'].sort(),
    );

    const enums = await client.query<{ typname: string }>(
      `SELECT t.typname
         FROM pg_type t
         JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' AND t.typtype = 'e'`,
    );
    expect(enums.rows.map((row) => row.typname).sort()).toEqual(
      ['reservation_status', 'sport_type', 'user_role'].sort(),
    );

    const exclusion = await client.query<{ conname: string }>(
      `SELECT conname
         FROM pg_constraint
        WHERE conname = 'no_overlapping_active_reservations'`,
    );
    expect(exclusion.rowCount).toBe(1);
  });
});

describe('docs/DATABASE.md §3 — anti double booking en el motor', () => {
  it('rechaza con 23P01 dos rangos solapados en la misma cancha con estados activos', async () => {
    await insertReservation({
      startAt: '2026-12-22T01:00:00Z',
      endAt: '2026-12-22T02:00:00Z',
      status: 'CONFIRMED',
    });

    const overlapping = insertReservation({
      startAt: '2026-12-22T01:30:00Z',
      endAt: '2026-12-22T02:30:00Z',
      status: 'CONFIRMED',
    });

    const error = await overlapping.then(
      () => null,
      (thrown: unknown) => asPgError(thrown),
    );
    expect(error?.code).toBe('23P01');
    expect(error?.constraint).toBe('no_overlapping_active_reservations');
  });

  it('permite el mismo rango en canchas distintas y en estados liberados', async () => {
    await insertReservation({
      startAt: '2026-12-22T03:00:00Z',
      endAt: '2026-12-22T04:00:00Z',
      status: 'CONFIRMED',
    });

    await expect(
      insertReservation({
        fieldId: OTHER_FIELD_ID,
        startAt: '2026-12-22T03:00:00Z',
        endAt: '2026-12-22T04:00:00Z',
        status: 'LOCKED',
        expiresAt: '2026-12-22T03:10:00Z',
      }),
    ).resolves.toBeTypeOf('string');

    await expect(
      insertReservation({
        startAt: '2026-12-22T03:00:00Z',
        endAt: '2026-12-22T04:00:00Z',
        status: 'CANCELLED',
      }),
    ).resolves.toBeTypeOf('string');
  });
});

describe('docs/DATABASE.md §3 — chk_lock_has_expiry', () => {
  it('rechaza un LOCKED sin expires_at', async () => {
    const violation = insertReservation({
      startAt: '2026-12-22T05:00:00Z',
      endAt: '2026-12-22T06:00:00Z',
      status: 'LOCKED',
      expiresAt: null,
    });

    const error = await violation.then(
      () => null,
      (thrown: unknown) => asPgError(thrown),
    );
    expect(error?.code).toBe('23514');
    expect(error?.constraint).toBe('chk_lock_has_expiry');
  });
});

describe('docs/DATABASE.md §5 — trigger trg_reservations_notify', () => {
  it('emite pg_notify con field_id y status en INSERT y UPDATE de status', async () => {
    const listener = new Client({ connectionString: databaseUrl });
    await listener.connect();
    const received: Array<Record<string, unknown>> = [];
    listener.on('notification', (message) => {
      if (message.channel !== 'field_availability_changed' || !message.payload) return;
      received.push(JSON.parse(message.payload) as Record<string, unknown>);
    });
    await listener.query('LISTEN field_availability_changed');

    try {
      const reservationId = await insertReservation({
        startAt: '2026-12-22T07:00:00Z',
        endAt: '2026-12-22T08:00:00Z',
        status: 'LOCKED',
        expiresAt: '2026-12-22T07:10:00Z',
      });

      const onInsert = await waitForNotification(
        received,
        (payload) => payload.reservation_id === reservationId,
      );
      expect(onInsert.field_id).toBe(FIELD_ID);
      expect(onInsert.status).toBe('LOCKED');

      await client.query(`UPDATE reservations SET status = 'CONFIRMED' WHERE id = $1`, [
        reservationId,
      ]);

      const onUpdate = await waitForNotification(
        received,
        (payload) => payload.reservation_id === reservationId && payload.status === 'CONFIRMED',
      );
      expect(onUpdate.field_id).toBe(FIELD_ID);
      expect(onUpdate.status).toBe('CONFIRMED');
    } finally {
      await listener.end();
    }
  });
});
