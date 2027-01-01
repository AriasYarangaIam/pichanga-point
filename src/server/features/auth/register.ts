/**
 * `POST /_api/v1/auth/register` (`docs/API.md` §3.A, D1).
 *
 * Valida con TypeBox, normaliza el email con `trim().toLowerCase()`, hashea la
 * contraseña con scrypt, crea usuario + sesión en PostgreSQL y responde `201`
 * con el perfil público y la cookie `pp_session`. Un email duplicado deja que
 * PostgreSQL emita `23505`, que `errors.ts` traduce a `409 RESOURCE_ALREADY_EXISTS`.
 */
import { Value } from '@sinclair/typebox/value';
import type { Handler } from 'hono';

import { db } from '../../db/client';
import { AppError } from '../../lib/errors';
import { hashPassword } from '../../lib/password';
import { authRegisterBodySchema } from '../../lib/schemas';
import { createSession, setSessionCookie } from '../../lib/session';
import type { AppEnv } from '../../middleware/auth';

export const registerHandler: Handler<AppEnv> = async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError('VALIDATION_ERROR');
  }

  const body = Value.Parse(authRegisterBodySchema, rawBody);
  const email = body.email.trim().toLowerCase();

  const passwordHash = await hashPassword(body.password);

  const user = await db
    .insertInto('users')
    .values({
      email,
      password_hash: passwordHash,
      full_name: body.fullName,
      phone: body.phone,
    })
    .returning(['id', 'full_name', 'email', 'phone', 'role'])
    .executeTakeFirstOrThrow();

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
    201,
  );
};
