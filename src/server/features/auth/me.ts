/**
 * `GET /_api/v1/auth/me` (`docs/API.md` §3.A).
 *
 * Requiere sesión válida (`requireAuth`); devuelve el perfil mínimo del usuario
 * autenticado sin `password_hash`.
 */
import type { Handler } from 'hono';

import type { AppEnv } from '../../middleware/auth';

export const meHandler: Handler<AppEnv> = (c) => {
  const user = c.get('user');

  return c.json(
    {
      data: {
        id: user.id,
        fullName: user.fullName,
        role: user.role,
      },
    },
    200,
  );
};
