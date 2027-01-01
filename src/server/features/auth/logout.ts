/**
 * `POST /_api/v1/auth/logout` (`docs/API.md` §3.A, D4).
 *
 * Requiere sesión válida (`requireAuth`); revoca la sesión en PostgreSQL,
 * limpia la cookie (`pp_session=` con `Max-Age=0`) y responde `204` sin cuerpo.
 */
import type { Handler } from 'hono';
import { getCookie } from 'hono/cookie';

import { AppError } from '../../lib/errors';
import { SESSION_COOKIE, clearSessionCookie, revokeSession } from '../../lib/session';
import type { AppEnv } from '../../middleware/auth';

export const logoutHandler: Handler<AppEnv> = async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token === undefined || token.length === 0) {
    throw new AppError('UNAUTHORIZED');
  }

  await revokeSession(token);
  clearSessionCookie(c);

  return c.body(null, 204);
};
