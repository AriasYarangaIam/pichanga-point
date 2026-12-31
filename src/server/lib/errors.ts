/**
 * Catálogo de errores de dominio y mapeo global a respuestas HTTP
 * (`docs/API.md` §2 y `docs/BACKEND.md` §6).
 *
 * Todo error que cruza `app.onError(errorHandler)` sale con el formato
 * `{ error: { code, message } }`, sin claves adicionales y sin exponer
 * stack traces ni detalles internos.
 */
import { AssertError, ParseError } from '@sinclair/typebox/value';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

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

/** HTTP status que corresponde a cada código (`docs/API.md` §2). */
const STATUS_BY_CODE: Record<ErrorCode, ContentfulStatusCode> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  SLOT_ALREADY_TAKEN: 409,
  RESOURCE_ALREADY_EXISTS: 409,
  INVALID_STATE_TRANSITION: 409,
  LOCK_EXPIRED: 410,
  INTERNAL_SERVER_ERROR: 500,
};

/** Mensajes por defecto: lenguaje de usuario, nunca detalles técnicos. */
const DEFAULT_MESSAGE_BY_CODE: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  UNAUTHORIZED: 'La sesión no es válida o expiró.',
  FORBIDDEN: 'No tiene permiso sobre este recurso.',
  NOT_FOUND: 'El recurso solicitado no existe.',
  SLOT_ALREADY_TAKEN: 'El horario seleccionado acaba de ser reservado por otro jugador.',
  RESOURCE_ALREADY_EXISTS: 'Ya existe un registro con los mismos datos.',
  INVALID_STATE_TRANSITION: 'El estado actual de la reserva no permite esa operación.',
  LOCK_EXPIRED: 'El tiempo para confirmar la reserva venció.',
  INTERNAL_SERVER_ERROR: 'Ocurrió un error interno. Intente nuevamente más tarde.',
};

/** Error de negocio controlado: viaja con su código y su HTTP status. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGE_BY_CODE[code]);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

/** Códigos nativos de PostgreSQL que el contrato traduce (`docs/BACKEND.md` §6). */
const PG_EXCLUSION_VIOLATION = '23P01';
const PG_UNIQUE_VIOLATION = '23505';

function postgresCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function isTypeBoxValidationError(error: unknown): boolean {
  return error instanceof AssertError || error instanceof ParseError;
}

/** Traduce cualquier error a un `AppError` del catálogo. */
function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (isTypeBoxValidationError(error)) return new AppError('VALIDATION_ERROR');

  switch (postgresCodeOf(error)) {
    case PG_EXCLUSION_VIOLATION:
      return new AppError('SLOT_ALREADY_TAKEN');
    case PG_UNIQUE_VIOLATION:
      return new AppError('RESOURCE_ALREADY_EXISTS');
    default:
      return new AppError('INTERNAL_SERVER_ERROR');
  }
}

/**
 * Handler global de Hono (`app.onError(errorHandler)`).
 * Los errores no controlados se registran internamente y nunca se filtran al cliente.
 */
export function errorHandler(error: unknown, c: Context): Response {
  const appError = toAppError(error);

  if (appError.code === 'INTERNAL_SERVER_ERROR') {
    console.error('[pichanga-api] error no controlado', {
      code: appError.code,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
  }

  return c.json(
    { error: { code: appError.code, message: appError.message } },
    appError.status,
  );
}
