import { Hono } from 'hono';

/**
 * Ensamblaje de Hono (docs/BACKEND.md §4).
 *
 * Sprint 0: sin rutas de negocio. Cualquier petición bajo `/_api/v1/*`
 * responde `404` con cuerpo vacío. Los slices se montan en sus sprints
 * (docs/API.md §3) y el contrato de errores llega en S1.
 */
export const app = new Hono().basePath('/_api/v1').notFound((c) => c.body(null, 404));

export type AppType = typeof app;
