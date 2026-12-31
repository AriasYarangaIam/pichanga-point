/**
 * STUB — Sprint 1, fase RED. La implementación llega en la fase GREEN.
 *
 * Esquemas TypeBox compartidos de todos los endpoints de docs/API.md §3.
 */
import type { TSchema } from '@sinclair/typebox';

function notImplemented(): never {
  throw new Error('Not implemented');
}

const stub: TSchema = new Proxy({} as TSchema, {
  get() {
    return notImplemented();
  },
});

// Params
export const slugParamsSchema: TSchema = stub;
export const idParamsSchema: TSchema = stub;
export const fieldIdParamsSchema: TSchema = stub;
export const venueIdParamsSchema: TSchema = stub;

// Bodies
export const authRegisterBodySchema: TSchema = stub;
export const authLoginBodySchema: TSchema = stub;
export const reservationLockBodySchema: TSchema = stub;
export const reservationConfirmBodySchema: TSchema = stub;
export const adminBlockBodySchema: TSchema = stub;
export const adminPricingBodySchema: TSchema = stub;
export const adminStatusBodySchema: TSchema = stub;

// Queries
export const catalogVenuesQuerySchema: TSchema = stub;
export const availabilityQuerySchema: TSchema = stub;
export const adminScheduleQuerySchema: TSchema = stub;
