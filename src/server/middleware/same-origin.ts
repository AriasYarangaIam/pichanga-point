/**
 * Protección CSRF / Same-Origin para mutaciones (`docs/API.md` §1, `docs/BACKEND.md` §3, D5).
 *
 * - Solo aplica a `POST`, `PUT`, `PATCH` y `DELETE`; `GET`, `HEAD` y `OPTIONS` pasan.
 * - Exige `Origin` presente, distinto de `null` y equal al origen efectivo.
 * - Origen esperado: `APP_ORIGIN`, luego `X-Forwarded-Proto`/`X-Forwarded-Host`
 *   (proxy reverso) y, como fallback, `new URL(c.req.url).origin`.
 * - Si falla, lanza `AppError('FORBIDDEN')` (403) antes de ejecutar el handler.
 */
import type { MiddlewareHandler } from 'hono';

import { AppError } from '../lib/errors';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function firstForwardedValue(value: string | null): string | undefined {
  if (value === null) return undefined;
  const first = value.split(',')[0]?.trim();
  return first !== undefined && first.length > 0 ? first : undefined;
}

function resolveExpectedOrigin(requestUrl: string, headers: Headers): string {
  const configured = process.env.APP_ORIGIN?.trim();
  if (configured !== undefined && configured.length > 0) return configured;

  const forwardedProto = firstForwardedValue(headers.get('x-forwarded-proto'));
  const forwardedHost = firstForwardedValue(headers.get('x-forwarded-host'));
  if (forwardedProto !== undefined && forwardedHost !== undefined) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  return new URL(requestUrl).origin;
}

function normalizeOrigin(value: string | null): string | undefined {
  if (value === null || value === '' || value === 'null') return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export const sameOrigin: MiddlewareHandler = async (c, next) => {
  if (!MUTATING_METHODS.has(c.req.method.toUpperCase())) {
    await next();
    return;
  }

  const expected = normalizeOrigin(resolveExpectedOrigin(c.req.url, c.req.raw.headers));
  const actual = normalizeOrigin(c.req.header('origin') ?? null);

  if (expected === undefined || actual === undefined || actual !== expected) {
    throw new AppError('FORBIDDEN');
  }

  await next();
};
