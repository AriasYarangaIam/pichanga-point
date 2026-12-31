/**
 * Middleware de autenticación stateful (`docs/BACKEND.md` §5.A).
 *
 * Lee la cookie `pp_session`, valida el hash del token en PostgreSQL
 * (`expires_at > NOW()`) e inyecta el usuario en `c.get('user')`.
 * Sin cookie o con sesión inválida/expirada responde `401 UNAUTHORIZED`.
 */
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';

import { AppError } from '../lib/errors';
import {
  SESSION_COOKIE,
  findUserBySessionToken,
  type SessionUser,
} from '../lib/session';

export interface AppEnv {
  Variables: {
    user: SessionUser;
  };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token === undefined || token.length === 0) {
    throw new AppError('UNAUTHORIZED');
  }

  const user = await findUserBySessionToken(token);
  if (user === undefined) {
    throw new AppError('UNAUTHORIZED');
  }

  c.set('user', user);
  await next();
};
