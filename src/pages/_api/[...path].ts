import type { APIRoute } from 'astro';

import { app } from '../../server/app';

/** Puente catch-all de Astro hacia Hono (docs/BACKEND.md §4). */
export const ALL: APIRoute = ({ request }) => app.fetch(request);
