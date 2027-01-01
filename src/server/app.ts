import { Hono } from 'hono';

import { authRoutes } from './features/auth';
import { errorHandler } from './lib/errors';
import type { AppEnv } from './middleware/auth';
import { sameOrigin } from './middleware/same-origin';

/**
 * Ensamblaje de Hono (`docs/BACKEND.md` §4).
 *
 * - `errorHandler` traduce todo error al contrato `{ error: { code, message } }`
 *   (`docs/API.md` §2).
 * - `sameOrigin` protege las mutaciones (`docs/BACKEND.md` §3, D5).
 * - `authRoutes` monta el slice S2 en `/_api/v1/auth` (`docs/API.md` §3.A).
 */
export const app = new Hono<AppEnv>()
  .basePath('/_api/v1')
  .onError(errorHandler)
  .notFound((c) => c.body(null, 404))
  .use('*', sameOrigin)
  .route('/auth', authRoutes);

export type AppType = typeof app;
