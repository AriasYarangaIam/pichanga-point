/**
 * Sprint 1 — Contrato de errores (SPRINTS.md §4 S1).
 *
 * Cada describe/it cita la sección del contrato que cubre:
 *  - `docs/API.md` §2: formato `{ error: { code, message } }` y catálogo de códigos.
 *  - `docs/BACKEND.md` §6: mapeo de errores de dominio, TypeBox y PostgreSQL,
 *    y respuesta `500` sin filtrar stack traces ni detalles internos.
 *
 * Se ejerce el handler real (`app.onError`) sobre una app Hono de sondeo: sin
 * handlers ni endpoints de negocio.
 */
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import { AppError, errorHandler, type ErrorCode } from '../../src/server/lib/errors.ts';

interface ErrorBody {
  error: { code: string; message: string };
}

function appThrowing(thrown: unknown): Hono {
  const app = new Hono();
  app.onError(errorHandler);
  app.get('/_api/v1/probe', () => {
    throw thrown;
  });
  return app;
}

async function respondWith(thrown: unknown): Promise<{
  status: number;
  body: ErrorBody;
  contentType: string | null;
}> {
  const response = await appThrowing(thrown).request('/_api/v1/probe');
  const contentType = response.headers.get('content-type');
  const body = (await response.json()) as ErrorBody;
  return { status: response.status, body, contentType };
}

describe('docs/API.md §2 — formato de respuesta de error', () => {
  it('docs/API.md §2: responde { error: { code, message } } con el status del código', async () => {
    const { status, body, contentType } = await respondWith(
      new AppError('NOT_FOUND', 'El recurso solicitado no existe.'),
    );

    expect(status).toBe(404);
    expect(contentType).toContain('application/json');
    expect(body).toEqual({
      error: { code: 'NOT_FOUND', message: 'El recurso solicitado no existe.' },
    });
  });

  it('docs/API.md §2: el cuerpo solo expone las claves error, code y message', async () => {
    const { body } = await respondWith(new AppError('FORBIDDEN', 'No tiene permiso sobre este recurso.'));

    expect(Object.keys(body)).toEqual(['error']);
    expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
  });
});

describe('docs/API.md §2 y docs/BACKEND.md §6 — catálogo de códigos de AppError', () => {
  const CATALOGUE: ReadonlyArray<readonly [ErrorCode, number]> = [
    ['VALIDATION_ERROR', 400],
    ['UNAUTHORIZED', 401],
    ['FORBIDDEN', 403],
    ['NOT_FOUND', 404],
    ['SLOT_ALREADY_TAKEN', 409],
    ['RESOURCE_ALREADY_EXISTS', 409],
    ['INVALID_STATE_TRANSITION', 409],
    ['LOCK_EXPIRED', 410],
    ['INTERNAL_SERVER_ERROR', 500],
  ];

  for (const [code, expectedStatus] of CATALOGUE) {
    it(`docs/API.md §2: AppError ${code} responde ${expectedStatus}`, async () => {
      const { status, body } = await respondWith(new AppError(code, 'mensaje de prueba'));

      expect(status).toBe(expectedStatus);
      expect(body.error.code).toBe(code);
      expect(body.error.message).toBe('mensaje de prueba');
    });
  }
});

describe('docs/BACKEND.md §6 — errores nativos de PostgreSQL', () => {
  it('docs/BACKEND.md §6: 23P01 -> 409 SLOT_ALREADY_TAKEN', async () => {
    const pgError = Object.assign(new Error('conflicting key value violates exclusion constraint'), {
      code: '23P01',
      constraint: 'no_overlapping_active_reservations',
    });

    const { status, body } = await respondWith(pgError);

    expect(status).toBe(409);
    expect(body.error.code).toBe('SLOT_ALREADY_TAKEN');
    expect(body.error.message).toBe('El horario seleccionado acaba de ser reservado por otro jugador.');
    expect(body.error.message).not.toContain('exclusion constraint');
  });

  it('docs/BACKEND.md §6: 23505 -> 409 RESOURCE_ALREADY_EXISTS', async () => {
    const pgError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      constraint: 'users_email_key',
    });

    const { status, body } = await respondWith(pgError);

    expect(status).toBe(409);
    expect(body.error.code).toBe('RESOURCE_ALREADY_EXISTS');
    expect(body.error.message).not.toContain('unique constraint');
    expect(body.error.message).not.toContain('users_email_key');
  });
});

describe('docs/BACKEND.md §6 — errores de validación TypeBox', () => {
  it('docs/BACKEND.md §6: un schema TypeBox inválido -> 400 VALIDATION_ERROR', async () => {
    const schema = Type.Object({ fieldId: Type.String({ format: 'uuid' }) });
    let validationThrown: unknown;
    try {
      Value.Assert(schema, { fieldId: 'no-es-un-uuid' });
    } catch (error) {
      validationThrown = error;
    }
    expect(validationThrown).toBeDefined();

    const { status, body } = await respondWith(validationThrown);

    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('docs/BACKEND.md §6 — error no controlado', () => {
  it('docs/BACKEND.md §6: responde 500 INTERNAL_SERVER_ERROR sin filtrar detalles internos', async () => {
    const internal = new Error('fallo en la consulta: password=secreto de linea 42');

    const { status, body } = await respondWith(internal);

    expect(status).toBe(500);
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(body.error.message.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('secreto');
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('fallo en la consulta');
    expect(serialized).not.toContain('stack');
    expect(serialized).not.toContain('.ts:');
  });

  it('docs/BACKEND.md §6: registra el error internamente con log estructurado', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await respondWith(new Error('detalle interno que no debe verse'));
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
