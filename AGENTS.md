# Pichanga Point — AGENTS.md

Monolito modular B2B2C para reserva de canchas deportivas. Un solo artefacto desplegable: **Astro SSR + Hono (`/_api/v1/*`) + Preact Signals + Tailwind CSS v4 + Kysely + PostgreSQL 16+**.

Los detalles técnicos y de negocio viven en `docs/`. Lee únicamente el documento relevante antes de modificar esa capa.

## Restricciones duras del stack
- **UI:** Usar `.astro` por defecto; solo **Preact + `@preact/signals`** en `src/islands/` para estado reactivo. **Prohibido React** y librerías de UI pesadas (MUI, Chakra, AntD).
- **Datos:** Usar **Kysely** con tipos generados por `kysely-codegen`. **Prohibido ORMs** (Prisma, Drizzle, TypeORM) y **prohibido Redis**.
- **Contratos:** Validar entradas con **TypeBox** y consumir la API desde el cliente únicamente vía **Hono RPC** (`src/lib/api.ts`). **Prohibido Zod**.
- **Consistencia:** El *double booking* se previene en PostgreSQL (`tstzrange` + `btree_gist`) con expiración perezosa en transacción.
- **UX:** Cero jerga técnica en la interfaz visible al usuario (sin menciones a API, SSE, MVP, DB ni códigos HTTP).

## Mapa del repositorio
| Ruta | Responsabilidad |
| :--- | :--- |
| `src/pages/_api/[...path].ts` | Puente de Astro SSR hacia Hono (`/_api/v1/*`) |
| `src/server/features/` | *Vertical Slices* del backend (Functional Core + Kysely) |
| `src/server/db/` | Cliente Kysely, `types.generated.ts` y `LISTEN/NOTIFY` |
| `src/pages/` y `src/components/` | Rutas web públicas/B2B y componentes Astro estáticos |
| `src/islands/` | Componentes interactivos en Preact + Signals |
| `src/styles/global.css` | Tailwind CSS v4 + Design Tokens (`docs/DESIGN.md`) |

## Fuentes de verdad (leer bajo demanda)
- `docs/DATABASE.md` — Esquema SQL, `tstzrange`, `btree_gist`, estados y `NOTIFY`.
- `docs/API.md` — Contrato interno BFF (`/_api/v1/*`), errores y payloads.
- `docs/BACKEND.md` — Arquitectura *Vertical Slices*, sesiones `HttpOnly` y Hub SSE.
- `docs/FRONTEND.md` — Rutas web, islas Preact, Hono RPC y manejo de sesión.
- `docs/DESIGN.md` — Tokens de color, tipografía (`Inter`), secciones y paginado.
- `ARCHITECTURE.md` — Arquitectura principal, decisiones (ADR) y flujos transversales.
- `SPRINTS.md` — Plan de sprints, módulo por módulo, y reglas de calidad de tests.

## Comandos de verificación
```bash
pnpm run typecheck      # Astro check + tsc --noEmit
pnpm run db:codegen     # Regenera src/server/db/types.generated.ts desde Postgres
pnpm run test           # Vitest (unitarios de dominio + integración con Postgres)
pnpm run build          # Verifica build de producción Astro SSR
```