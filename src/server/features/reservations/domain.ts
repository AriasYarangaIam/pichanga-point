/**
 * STUB — Sprint 1, fase RED. La implementación llega en la fase GREEN.
 *
 * Functional Core de reservas: máquina de estados (docs/DATABASE.md §4),
 * validación de rangos horarios y precio (docs/BACKEND.md §5.B, docs/API.md §C).
 */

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

function notImplemented(): never {
  throw new Error('Not implemented');
}

export function canTransition(_from: ReservationStatus, _to: ReservationStatus): boolean {
  return notImplemented();
}

export function assertTransition(_from: ReservationStatus, _to: ReservationStatus): void {
  notImplemented();
}

export function validateSlotRange(_input: SlotValidationInput): void {
  notImplemented();
}

export function priceCentsForSlot(_input: SlotPriceInput): number {
  return notImplemented();
}

export function isReferentialPrice(_isPriceVerified: boolean): boolean {
  return notImplemented();
}
