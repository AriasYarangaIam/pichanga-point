# S0 — Fundamentos e infraestructura

Sprint 0 de `SPRINTS.md` §4: estructura del proyecto, base de datos y CI. Ningún feature.
Rama `sprint/0-fundamentos` desde `develop`. Se ejecuta porque el repositorio solo contenía documentación y bloqueaba la fase RED de S1.

## Specs

- **S1** — "scaffold Astro SSR + TS estricto" (`SPRINTS.md` §4 S0).
- **S2** — "puente `src/pages/_api/[...path].ts` → Hono (responde 404 vacío, sin rutas de negocio)".
- **S3** — "Vitest; Postgres 16 en Docker para tests".
- **S4** — "migraciones SQL con el esquema completo de `docs/DATABASE.md` (tablas, enums, constraint anti overlap, trigger `notify_field_availability`)".
- **S5** — "pipeline `db:codegen`".
- **S6** — "CI (typecheck/test/build) sobre `DEVELOP`".
- **S7** — Tests RED de S0, verbatim de `SPRINTS.md` §4 S0: "`tests/integration/db/migrations.test.ts`: el esquema aplica limpio dos veces (idempotencia); insertar dos rangos que se solapan en la misma cancha con estados activos rechaza con `23P01` (`docs/DATABASE.md` §3); insertar `LOCKED` sin `expires_at` viola `chk_lock_has_expiry`; `UPDATE/INSERT` sobre `reservations` dispara `pg_notify` con `field_id` y `status` (§5)".
- **S8** — "`pnpm run typecheck|test|build` verdes en CI; la DB del esquema levanta con un comando".
- **S9** — "Fuera de alcance: cualquier endpoint de negocio, cualquier isla" (`SPRINTS.md` §4 S0).

## Tasks

- T1 (S7) — tests de integración de esquema, exclusión y trigger — route: inline — commit: `59152e9`
- T2 (S1, S3) — scaffold Astro SSR estricto + Vitest + compose Postgres 16 — route: inline — commit: `557ec83`
- T3 (S4, S2) — migración SQL idempotente, runner, puente Hono 404 — route: inline — commit: `8132b54`
- T4 (S5) — pipeline `db:codegen` — route: inline — commit: `8132b54`
- T5 (S6) — workflow CI typecheck/test/build — route: inline — commit: `e362326`

## Log

- **L1** — Solicitud original del usuario (fase RED de S1):

  > Lee `SPRINTS.md` (secciones §1, §2 y §4 S1), `ARCHITECTURE.md`, `docs/API.md`, `docs/DATABASE.md` (§4) y `docs/BACKEND.md` (§6). Inspecciona además el estado actual del repositorio y las rutas de carpetas definidas en `ARCHITECTURE.md` antes de escribir cualquier archivo.
  >
  > Objetivo — Sprint 1 (Fase 1 de 2: solo tests en RED):
  >
  > 1. Preparación de rama:
  >    - Verifica que el árbol de trabajo esté limpio y que estés sobre `DEVELOP` actualizado (nunca sobre `main`).
  >    - Crea y cámbiate a la rama `sprint/1-contracts-domain` desde `DEVELOP`.
  >
  > 2. Escribe únicamente la suite unitaria RED derivada 1:1 de los contratos (sin escribir implementación de producción aún):
  >    - `tests/unit/domain.test.ts`:
  >      - Cita explícitamente en cada `describe`/`it` la sección del contrato que cubre (`docs/DATABASE.md` §4, `docs/API.md`, etc.).
  >      - Máquina de estados completa: cada transición válida del §4 de `docs/DATABASE.md` acepta (ej. `LOCKED -> CONFIRMED`) y cada transición inválida rechaza con el error de dominio correspondiente (ej. `CONFIRMED -> LOCKED`, `EXPIRED -> *`, etc.).
  >      - Validación de rangos de horario: duración 59 min y 61 min inválidas; 60 min y 120 min válidas; slot en el pasado inválido; slot a 15 días inválido; slot a 13 días válido.
  >      - Cálculo de precio según duración y tarifa base/referencial definida en el contrato.
  >    - `tests/unit/errors.test.ts`:
  >      - Formato de respuesta `{ error: { code, message } }` (`docs/API.md` §2).
  >      - Mapeo de errores de Postgres y dominio (`docs/BACKEND.md` §6):
  >        - `23P01` -> `409 SLOT_ALREADY_TAKEN`
  >        - `23505` -> `409 RESOURCE_ALREADY_EXISTS`
  >        - Schema TypeBox inválido -> `400 VALIDATION_ERROR`
  >        - Error desconocido -> `500` sin filtrar stack trace ni detalles internos.
  >    - Validación de contratos TypeBox (en `tests/unit/schemas.test.ts` o dentro de `tests/unit/errors.test.ts`, siguiendo la convención del repo):
  >      - Casos válidos e inválidos para los esquemas TypeBox de todos los endpoints declarados en `docs/API.md` (sin montar handlers ni HTTP de negocio).
  >
  > 3. Verificación RED:
  >    - Ejecuta `pnpm run test` y confirma que los nuevos tests fallan en RED (sin `skip`, `only` ni `todo`).
  >    - Haz el commit inicial de pruebas usando Conventional Commits (ej. `test(s1): add contract unit tests for domain, errors and schemas`).
  >
  > Restricciones estrictas:
  > - NO implementes todavía `src/server/lib/errors.ts`, los esquemas TypeBox ni `src/server/features/reservations/domain.ts` (solo stubs mínimos de tipos/imports si Vitest/TS los exige para que el fallo sea de aserción y no de sintaxis; si los creas, que lancen `Not implemented`).
  > - NO montes endpoints, NO toques migraciones/DB, NO agregues middlewares de sesión ni código de frontend.
  > - Al terminar, muestra solo: la rama activa, los archivos de test creados, la salida resumida de `pnpm run test` en RED y el hash del commit. Detente aquí para revisión antes de pasar a implementación (GREEN).

- **L2** — Respuesta del usuario a los dos bloqueos reportados (árbol sucio y ausencia de andamiaje S0):
  - Árbol sucio: "Commitear en develop y luego ramificar".
  - Andamiaje S0: "Entonces realiza S0".

- **L3** — Evidencia: `develop` estaba en `f45a2a2` (solo docs) con `0/0` frente a `origin/develop`; árbol sucio con `M SPRINTS.md` y `references/` sin trackear, commiteado en `develop` como `f052204`. Docker Desktop estaba detenido y se inició; `postgres:16-alpine` disponible. El puerto 5432/5433/5434 del host están ocupados por otras bases, por lo que el servicio de tests usa 5435.
- **L4** — Evidencia RED (S0): primer `pnpm run test` con `tests/integration/db/migrations.test.ts` falló con `Cannot find module '../../../src/server/db/migrate.ts'` antes de existir migración ni runner.
- **L5** — Evidencia GREEN (S0): `pnpm run typecheck` 10 archivos / 0 errores; `pnpm run test` 1 archivo / 5 tests verdes; `pnpm run build` completo con adaptador `@astrojs/node`; `pnpm run db:migrate` y `pnpm run db:codegen` (5 tablas introspeccionadas) en verde. `types.generated.ts` queda fuera de git por `.gitignore`.
