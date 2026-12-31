/**
 * Functional Core de reservas: máquina de estados (`docs/DATABASE.md` §4),
 * validación de rangos horarios (`docs/BACKEND.md` §5.B) y precio en céntimos
 * (`docs/API.md` §3.C, `docs/DATABASE.md` §1).
 *
 * Funciones puras: sin base de datos, sin HTTP y sin reloj implícito (`now`
 * siempre se recibe por parámetro).
 */
import { AppError } from '../../lib/errors.ts';

export type ReservationStatus =
  | 'LOCKED'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'BLOCKED_BY_ADMIN';

export interface SlotRange {
  startAt: Date;
  endAt: Date;
}

export interface SlotValidationInput extends SlotRange {
  now: Date;
}

export interface SlotPriceInput extends SlotRange {
  hourlyPriceCents: number;
}

/** Lista literal de "Transiciones válidas" de `docs/DATABASE.md` §4. */
const TRANSITIONS: Readonly<Record<ReservationStatus, readonly ReservationStatus[]>> = {
  LOCKED: ['CONFIRMED', 'EXPIRED', 'CANCELLED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
  EXPIRED: [],
  BLOCKED_BY_ADMIN: ['CANCELLED'],
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** La duración de una reserva debe ser múltiplo de 60 minutos (`docs/BACKEND.md` §5.B). */
const SLOT_DURATION_STEP_MS = HOUR_MS;

/** Horizonte máximo de reserva: 14 días; el borde de 14 días es válido ("no supere"). */
const MAX_HORIZON_MS = 14 * DAY_MS;

export function canTransition(from: ReservationStatus, to: ReservationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: ReservationStatus, to: ReservationStatus): void {
  if (canTransition(from, to)) return;
  throw new AppError(
    'INVALID_STATE_TRANSITION',
    `No se puede pasar una reserva de ${from} a ${to}.`,
  );
}

export function validateSlotRange({ startAt, endAt, now }: SlotValidationInput): void {
  const startMs = startAt.getTime();
  const endMs = endAt.getTime();
  const nowMs = now.getTime();

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(nowMs)) {
    throw new AppError('VALIDATION_ERROR', 'El rango horario no es válido.');
  }

  const durationMs = endMs - startMs;
  if (durationMs <= 0) {
    throw new AppError('VALIDATION_ERROR', 'El horario de fin debe ser posterior al de inicio.');
  }
  if (durationMs % SLOT_DURATION_STEP_MS !== 0) {
    throw new AppError(
      'VALIDATION_ERROR',
      'La duración de la reserva debe ser múltiplo de 60 minutos.',
    );
  }
  if (startMs < nowMs) {
    throw new AppError('VALIDATION_ERROR', 'No se puede reservar un horario en el pasado.');
  }
  if (startMs > nowMs + MAX_HORIZON_MS) {
    throw new AppError(
      'VALIDATION_ERROR',
      'El horario supera el horizonte máximo de reserva de 14 días.',
    );
  }
}

/** Precio en céntimos: tarifa por hora multiplicada por las horas del rango. */
export function priceCentsForSlot({ startAt, endAt, hourlyPriceCents }: SlotPriceInput): number {
  const durationMs = endAt.getTime() - startAt.getTime();
  return Math.round((durationMs / HOUR_MS) * hourlyPriceCents);
}

/** El precio es referencial mientras la cancha no tenga tarifa verificada. */
export function isReferentialPrice(isPriceVerified: boolean): boolean {
  return !isPriceVerified;
}
