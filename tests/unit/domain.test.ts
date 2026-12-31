/**
 * Sprint 1 — Contratos y dominio puro (SPRINTS.md §4 S1).
 *
 * Cada describe/it cita la sección del contrato que cubre:
 *  - `docs/DATABASE.md` §4: máquina de estados de `reservations`.
 *  - `docs/BACKEND.md` §5.B: validación de rangos horarios (múltiplo de 60 min,
 *    no pasado, horizonte máximo de 14 días).
 *  - `docs/API.md` §C y `docs/DATABASE.md` §1: precio en céntimos y tarifa referencial.
 *
 * Corre en milisegundos y sin base de datos (docs/BACKEND.md §7).
 */
import { describe, expect, it } from 'vitest';

import {
  assertTransition,
  canTransition,
  isReferentialPrice,
  priceCentsForSlot,
  validateSlotRange,
  type ReservationStatus,
} from '../../src/server/features/reservations/domain.ts';
import { AppError } from '../../src/server/lib/errors.ts';

const ALL_STATUSES: readonly ReservationStatus[] = [
  'LOCKED',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED',
  'BLOCKED_BY_ADMIN',
];

/** docs/DATABASE.md §4 — lista literal de "Transiciones válidas". */
const VALID_TRANSITIONS: ReadonlyArray<readonly [ReservationStatus, ReservationStatus]> = [
  ['LOCKED', 'CONFIRMED'],
  ['LOCKED', 'EXPIRED'],
  ['LOCKED', 'CANCELLED'],
  ['CONFIRMED', 'CANCELLED'],
  ['BLOCKED_BY_ADMIN', 'CANCELLED'],
];

function isListedAsValid(from: ReservationStatus, to: ReservationStatus): boolean {
  return VALID_TRANSITIONS.some(([validFrom, validTo]) => validFrom === from && validTo === to);
}

function expectDomainError(fn: () => unknown, expectedCode: string): void {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(AppError);
  expect((thrown as AppError).code).toBe(expectedCode);
}

const NOW = new Date('2026-12-21T12:00:00Z');
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function slot(offsetMs: number, durationMinutes: number) {
  const startAt = new Date(NOW.getTime() + offsetMs);
  return {
    startAt,
    endAt: new Date(startAt.getTime() + durationMinutes * MINUTE_MS),
    now: NOW,
  };
}

describe('docs/DATABASE.md §4 — máquina de estados de reservations', () => {
  it('docs/DATABASE.md §4: acepta cada transición de la lista "Transiciones válidas"', () => {
    for (const [from, to] of VALID_TRANSITIONS) {
      expect(canTransition(from, to), `${from} -> ${to}`).toBe(true);
      expect(() => assertTransition(from, to), `${from} -> ${to}`).not.toThrow();
    }
  });

  it('docs/DATABASE.md §4: rechaza todo par fuera de "Transiciones válidas"', () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        if (isListedAsValid(from, to)) continue;
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(false);
        expectDomainError(() => assertTransition(from, to), 'INVALID_STATE_TRANSITION');
      }
    }
  });

  it('docs/DATABASE.md §4: CONFIRMED -> LOCKED se rechaza', () => {
    expect(canTransition('CONFIRMED', 'LOCKED')).toBe(false);
    expectDomainError(() => assertTransition('CONFIRMED', 'LOCKED'), 'INVALID_STATE_TRANSITION');
  });

  it('docs/DATABASE.md §4: EXPIRED -> * se rechaza hacia cualquier estado destino', () => {
    for (const to of ALL_STATUSES) {
      expect(canTransition('EXPIRED', to), `EXPIRED -> ${to}`).toBe(false);
      expectDomainError(() => assertTransition('EXPIRED', to), 'INVALID_STATE_TRANSITION');
    }
  });
});

describe('docs/BACKEND.md §5.B — validación de rangos horarios', () => {
  it('docs/BACKEND.md §5.B: duración de 59 min es inválida', () => {
    expectDomainError(() => validateSlotRange(slot(DAY_MS, 59)), 'VALIDATION_ERROR');
  });

  it('docs/BACKEND.md §5.B: duración de 61 min es inválida', () => {
    expectDomainError(() => validateSlotRange(slot(DAY_MS, 61)), 'VALIDATION_ERROR');
  });

  it('docs/BACKEND.md §5.B: duración de 60 min es válida', () => {
    expect(() => validateSlotRange(slot(DAY_MS, 60))).not.toThrow();
  });

  it('docs/BACKEND.md §5.B: duración de 120 min es válida', () => {
    expect(() => validateSlotRange(slot(DAY_MS, 120))).not.toThrow();
  });

  it('docs/BACKEND.md §5.B: un slot en el pasado es inválido', () => {
    expectDomainError(() => validateSlotRange(slot(-HOUR_MS, 60)), 'VALIDATION_ERROR');
  });

  it('docs/BACKEND.md §5.B: un slot a 15 días es inválido (horizonte máximo 14 días)', () => {
    expectDomainError(() => validateSlotRange(slot(15 * DAY_MS, 60)), 'VALIDATION_ERROR');
  });

  it('docs/BACKEND.md §5.B: un slot a 13 días es válido', () => {
    expect(() => validateSlotRange(slot(13 * DAY_MS, 60))).not.toThrow();
  });

  it('docs/BACKEND.md §5.B: un slot en el borde de 14 días es válido ("no supere" el horizonte)', () => {
    expect(() => validateSlotRange(slot(14 * DAY_MS, 60))).not.toThrow();
  });

  it('docs/BACKEND.md §5.B: un rango que termina antes de empezar es inválido', () => {
    const startAt = new Date(NOW.getTime() + DAY_MS);
    expectDomainError(
      () => validateSlotRange({ startAt, endAt: new Date(startAt.getTime() - MINUTE_MS), now: NOW }),
      'VALIDATION_ERROR',
    );
  });
});

describe('docs/API.md §C y docs/DATABASE.md §1 — precio en céntimos', () => {
  it('docs/API.md §C: 60 min con tarifa de 12000 céntimos cuesta 12000', () => {
    expect(priceCentsForSlot({ ...slot(DAY_MS, 60), hourlyPriceCents: 12000 })).toBe(12000);
  });

  it('docs/API.md §C: 120 min con tarifa de 12000 céntimos cuesta 24000', () => {
    expect(priceCentsForSlot({ ...slot(DAY_MS, 120), hourlyPriceCents: 12000 })).toBe(24000);
  });

  it('docs/API.md §C: 120 min con tarifa referencial de 14000 céntimos cuesta 28000', () => {
    expect(priceCentsForSlot({ ...slot(DAY_MS, 120), hourlyPriceCents: 14000 })).toBe(28000);
  });

  it('docs/API.md §C: el precio es referencial mientras la cancha no esté verificada', () => {
    expect(isReferentialPrice(false)).toBe(true);
    expect(isReferentialPrice(true)).toBe(false);
  });
});
