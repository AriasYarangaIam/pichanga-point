/** Sub-router Hono del slice `auth` montado en `/_api/v1/auth` (`docs/API.md` §3.A). */
import { Hono } from 'hono';

import { requireAuth, type AppEnv } from '../../middleware/auth';
import { loginHandler } from './login';
import { logoutHandler } from './logout';
import { meHandler } from './me';
import { registerHandler } from './register';

export const authRoutes = new Hono<AppEnv>()
  .post('/register', registerHandler)
  .post('/login', loginHandler)
  .post('/logout', requireAuth, logoutHandler)
  .get('/me', requireAuth, meHandler);
