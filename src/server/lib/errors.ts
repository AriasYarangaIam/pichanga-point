/**
 * STUB — Sprint 1, fase RED. La implementación llega en la fase GREEN.
 *
 * Catálogo de errores y `errorHandler` (docs/API.md §2, docs/BACKEND.md §6).
 */
import type { Context } from 'hono';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'SLOT_ALREADY_TAKEN'
  | 'RESOURCE_ALREADY_EXISTS'
  | 'INVALID_STATE_TRANSITION'
  | 'LOCK_EXPIRED'
  | 'INTERNAL_SERVER_ERROR';

export class AppError extends Error {
  readonly code: ErrorCode = 'INTERNAL_SERVER_ERROR';

  constructor(_code: ErrorCode, _message: string) {
    super(_message);
    throw new Error('Not implemented');
  }
}

export function errorHandler(_error: unknown, _c: Context): Response {
  throw new Error('Not implemented');
}
