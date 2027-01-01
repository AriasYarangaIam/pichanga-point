/**
 * `POST /_api/v1/auth/login` (`docs/API.md` §3.A, D1 y D6).
 *
 * Normaliza el email con `trim().toLowerCase()`, verifica el hash con scrypt y
 * crea una nueva fila en `sessions`. Contraseña incorrecta y email inexistente
 * producen exactamente el mismo `401 UNAUTHORIZED` (mismo `code` y `message`),
 * sin crear sesión ni revelar si el email existe.
 */
import { Value } from '@sinclair/typebox/value';
import type { Handler } from 'hono';

import { db } from '../../db/client';
import { AppError } from '../../lib/errors';
import { verifyPassword } from '../../lib/password';
import { authLoginBodySchema } from '../../lib/schemas';
import { createSession, setSessionCookie } from '../../lib/session';
import type { AppEnv } from '../../middleware/auth';

export const loginHandler: Handler<AppEnv> = async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError('VALIDATION_ERROR');
  }

  const body = Value.Parse(authLoginBodySchema, rawBody);
  const email = body.email.trim().toLowerCase();

  const user = await db
    .selectFrom('users')
    .select(['id', 'full_name', 'email', 'phone', 'role', 'password_hash'])
    .where('email', '=', email)
    .executeTakeFirst();

  if (user === undefined) {
    throw new AppError('UNAUTHORIZED');
  }

  const passwordMatches = await verifyPassword(body.password, user.password_hash);
  if (!passwordMatches) {
    throw new AppError('UNAUTHORIZED');
  }

  const { token } = await createSession(user.id, {
    ipAddress: c.req.header('x-forwarded-for') ?? null,
    userAgent: c.req.header('user-agent') ?? null,
  });
  setSessionCookie(c, token);

  return c.json(
    {
      data: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    },
    200,
  );
};
