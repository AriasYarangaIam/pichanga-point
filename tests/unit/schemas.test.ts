/**
 * Sprint 1 — Contratos TypeBox de todos los endpoints de docs/API.md §3.
 *
 * Cada describe cita la sección del contrato que cubre. Solo se valida el
 * esquema con `Value.Check`: sin handlers ni HTTP de negocio montado.
 *
 * Endpoints sin datos de entrada (no tienen esquema que validar):
 *  - `POST /_api/v1/auth/logout` (docs/API.md §3.A)
 *  - `GET  /_api/v1/auth/me` (docs/API.md §3.A)
 *  - `GET  /_api/v1/reservations/my` (docs/API.md §3.C)
 */
import type { TSchema } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';

import {
  adminBlockBodySchema,
  adminPricingBodySchema,
  adminScheduleQuerySchema,
  adminStatusBodySchema,
  authLoginBodySchema,
  authRegisterBodySchema,
  availabilityQuerySchema,
  catalogVenuesQuerySchema,
  fieldIdParamsSchema,
  idParamsSchema,
  reservationConfirmBodySchema,
  reservationLockBodySchema,
  slugParamsSchema,
  venueIdParamsSchema,
} from '../../src/server/lib/schemas.ts';

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const START_AT = '2026-12-22T01:00:00Z';
const END_AT = '2026-12-22T02:00:00Z';

function expectValid(schema: TSchema, value: unknown): void {
  expect(Value.Check(schema, value), `debería ser válido: ${JSON.stringify(value)}`).toBe(true);
}

function expectInvalid(schema: TSchema, value: unknown): void {
  expect(Value.Check(schema, value), `debería ser inválido: ${JSON.stringify(value)}`).toBe(false);
}

describe('docs/API.md §3.A — POST /_api/v1/auth/register', () => {
  const valid = {
    fullName: 'Carlos Mendoza',
    email: 'carlos@ejemplo.com',
    phone: '+51987654321',
    password: 'contrasena-larga',
  };

  it('docs/API.md §3.A: acepta el body del ejemplo del contrato', () => {
    expectValid(authRegisterBodySchema, valid);
  });

  it('docs/API.md §3.A: rechaza email inválido, campos ausentes y password corto', () => {
    expectInvalid(authRegisterBodySchema, { ...valid, email: 'carlos@' });
    expectInvalid(authRegisterBodySchema, { ...valid, fullName: '' });
    expectInvalid(authRegisterBodySchema, { ...valid, password: 'corta' });
    expectInvalid(authRegisterBodySchema, { email: valid.email, password: valid.password });
  });
});

describe('docs/API.md §3.A — POST /_api/v1/auth/login', () => {
  it('docs/API.md §3.A: acepta el body del ejemplo del contrato', () => {
    expectValid(authLoginBodySchema, { email: 'carlos@ejemplo.com', password: 'contrasena-larga' });
  });

  it('docs/API.md §3.A: rechaza email inválido y password ausente', () => {
    expectInvalid(authLoginBodySchema, { email: 'no-es-un-email', password: 'contrasena-larga' });
    expectInvalid(authLoginBodySchema, { email: 'carlos@ejemplo.com' });
  });
});

describe('docs/API.md §3.B — GET /_api/v1/catalog/venues', () => {
  it('docs/API.md §3.B: acepta la query del ejemplo y sin filtros', () => {
    expectValid(catalogVenuesQuerySchema, {});
    expectValid(catalogVenuesQuerySchema, { district: 'Miraflores', sport: 'FUTBOL_7', q: 'nombre' });
  });

  it('docs/API.md §3.B / docs/DATABASE.md §3: rechaza un sport fuera de sport_type', () => {
    expectInvalid(catalogVenuesQuerySchema, { sport: 'FUTBOL_9' });
    expectInvalid(catalogVenuesQuerySchema, { district: 123 });
  });
});

describe('docs/API.md §3.B — GET /_api/v1/catalog/venues/:slug', () => {
  it('docs/API.md §3.B: acepta el slug del ejemplo', () => {
    expectValid(slugParamsSchema, { slug: 'complejo-san-borja' });
  });

  it('docs/API.md §3.B: rechaza slug vacío o ausente', () => {
    expectInvalid(slugParamsSchema, { slug: '' });
    expectInvalid(slugParamsSchema, {});
  });
});

describe('docs/API.md §3.B — GET /_api/v1/catalog/fields/:fieldId/availability', () => {
  it('docs/API.md §3.B: acepta fieldId UUID y date YYYY-MM-DD', () => {
    expectValid(fieldIdParamsSchema, { fieldId: UUID });
    expectValid(availabilityQuerySchema, { date: '2026-12-21' });
  });

  it('docs/API.md §3.B: rechaza fieldId no UUID y date mal formada o ausente', () => {
    expectInvalid(fieldIdParamsSchema, { fieldId: 'no-es-uuid' });
    expectInvalid(availabilityQuerySchema, { date: '21/12/2026' });
    expectInvalid(availabilityQuerySchema, { date: '2026-12-21T00:00:00Z' });
    expectInvalid(availabilityQuerySchema, {});
  });
});

describe('docs/API.md §3.C — POST /_api/v1/reservations/lock', () => {
  const valid = { fieldId: UUID, startAt: START_AT, endAt: END_AT };

  it('docs/API.md §3.C: acepta el body del ejemplo del contrato', () => {
    expectValid(reservationLockBodySchema, valid);
  });

  it('docs/API.md §3.C / docs/BACKEND.md §5.B: rechaza UUID inválido y fechas no ISO-8601', () => {
    expectInvalid(reservationLockBodySchema, { ...valid, fieldId: 'abc' });
    expectInvalid(reservationLockBodySchema, { ...valid, startAt: '2026-12-22 01:00' });
    expectInvalid(reservationLockBodySchema, { ...valid, endAt: 'ayer' });
    expectInvalid(reservationLockBodySchema, { fieldId: UUID, startAt: START_AT });
  });
});

describe('docs/API.md §3.C — POST /_api/v1/reservations/:id/confirm', () => {
  it('docs/API.md §3.C: acepta id UUID y body con notes o vacío (opcional en MVP)', () => {
    expectValid(idParamsSchema, { id: UUID });
    expectValid(reservationConfirmBodySchema, { notes: 'Llegamos 10 min antes' });
    expectValid(reservationConfirmBodySchema, {});
  });

  it('docs/API.md §3.C: rechaza id no UUID y notes no textual', () => {
    expectInvalid(idParamsSchema, { id: 'abc' });
    expectInvalid(reservationConfirmBodySchema, { notes: 123 });
  });
});

describe('docs/API.md §3.C — POST /_api/v1/reservations/:id/cancel', () => {
  it('docs/API.md §3.C: acepta el id UUID', () => {
    expectValid(idParamsSchema, { id: UUID });
  });

  it('docs/API.md §3.C: rechaza id ausente', () => {
    expectInvalid(idParamsSchema, {});
  });
});

describe('docs/API.md §3.D — GET /_api/v1/admin/venues/:venueId/schedule', () => {
  it('docs/API.md §3.D: acepta venueId UUID y date YYYY-MM-DD', () => {
    expectValid(venueIdParamsSchema, { venueId: UUID });
    expectValid(adminScheduleQuerySchema, { date: '2026-12-21' });
  });

  it('docs/API.md §3.D: rechaza venueId no UUID y date mal formada', () => {
    expectInvalid(venueIdParamsSchema, { venueId: 'no-es-uuid' });
    expectInvalid(adminScheduleQuerySchema, { date: 'manana' });
  });
});

describe('docs/API.md §3.D — POST /_api/v1/admin/fields/:fieldId/block', () => {
  const valid = {
    startAt: END_AT,
    endAt: '2026-12-22T03:00:00Z',
    guestName: 'Juan Pérez (WhatsApp)',
    guestPhone: '+51912345678',
    notes: 'Adelantó S/ 50 por Yape',
  };

  it('docs/API.md §3.D: acepta el body del ejemplo del contrato', () => {
    expectValid(adminBlockBodySchema, valid);
  });

  it('docs/API.md §3.D: acepta el body mínimo con invitado (guestPhone y notes opcionales)', () => {
    expectValid(adminBlockBodySchema, {
      startAt: valid.startAt,
      endAt: valid.endAt,
      guestName: valid.guestName,
    });
  });

  it('docs/API.md §3.D: rechaza invitado ausente o vacío y fechas no ISO-8601', () => {
    expectInvalid(adminBlockBodySchema, { startAt: valid.startAt, endAt: valid.endAt });
    expectInvalid(adminBlockBodySchema, { ...valid, guestName: '' });
    expectInvalid(adminBlockBodySchema, { ...valid, startAt: '2026-12-22 02:00' });
  });
});

describe('docs/API.md §3.D — PATCH /_api/v1/admin/fields/:fieldId/pricing', () => {
  it('docs/API.md §3.D: acepta hourlyPriceCents entero del ejemplo y el límite 0', () => {
    expectValid(adminPricingBodySchema, { hourlyPriceCents: 14000 });
    expectValid(adminPricingBodySchema, { hourlyPriceCents: 0 });
  });

  it('docs/API.md §3.D: rechaza precio negativo, decimal y no numérico', () => {
    expectInvalid(adminPricingBodySchema, { hourlyPriceCents: -1 });
    expectInvalid(adminPricingBodySchema, { hourlyPriceCents: 140.5 });
    expectInvalid(adminPricingBodySchema, { hourlyPriceCents: '14000' });
  });
});

describe('docs/API.md §3.D — PATCH /_api/v1/admin/reservations/:id/status', () => {
  it('docs/API.md §3.D: acepta el body del ejemplo del contrato', () => {
    expectValid(adminStatusBodySchema, { status: 'CANCELLED', notes: 'Cliente reprogramó' });
    expectValid(adminStatusBodySchema, { status: 'CANCELLED' });
  });

  it('docs/API.md §3.D: solo admite CANCELLED (cancelar reserva o liberar bloqueo)', () => {
    expectInvalid(adminStatusBodySchema, { status: 'CONFIRMED' });
    expectInvalid(adminStatusBodySchema, { status: 'LOCKED' });
    expectInvalid(adminStatusBodySchema, {});
  });
});

describe('docs/API.md §3.E — GET /_api/v1/events/fields/:fieldId', () => {
  it('docs/API.md §3.E: acepta el fieldId UUID', () => {
    expectValid(fieldIdParamsSchema, { fieldId: UUID });
  });

  it('docs/API.md §3.E: rechaza el fieldId no UUID', () => {
    expectInvalid(fieldIdParamsSchema, { fieldId: 'abc' });
  });
});
