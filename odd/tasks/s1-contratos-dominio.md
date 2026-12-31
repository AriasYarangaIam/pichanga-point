# S1 — Contratos y dominio puro (fase RED)

Sprint 1 de `SPRINTS.md` §4: `src/server/lib/errors.ts`, esquemas TypeBox compartidos y `features/reservations/domain.ts`. Sin DB, sin HTTP de negocio.
Rama `sprint/1-contracts-domain`, apilada sobre `sprint/0-fundamentos` porque la rama de S0 aún no está integrada a `develop` por PR.

## Specs

- **S1** — "Escribe únicamente la suite unitaria RED derivada 1:1 de los contratos (sin escribir implementación de producción aún)".
- **S2** — "Cita explícitamente en cada `describe`/`it` la sección del contrato que cubre (`docs/DATABASE.md` §4, `docs/API.md`, etc.)."
- **S3** — "Máquina de estados completa: cada transición válida del §4 de `docs/DATABASE.md` acepta (ej. `LOCKED -> CONFIRMED`) y cada transición inválida rechaza con el error de dominio correspondiente (ej. `CONFIRMED -> LOCKED`, `EXPIRED -> *`, etc.)."
- **S4** — "Validación de rangos de horario: duración 59 min y 61 min inválidas; 60 min y 120 min válidas; slot en el pasado inválido; slot a 15 días inválido; slot a 13 días válido."
- **S5** — "Cálculo de precio según duración y tarifa base/referencial definida en el contrato."
- **S6** — "Formato de respuesta `{ error: { code, message } }` (`docs/API.md` §2)."
- **S7** — "Mapeo de errores de Postgres y dominio (`docs/BACKEND.md` §6): `23P01` -> `409 SLOT_ALREADY_TAKEN`; `23505` -> `409 RESOURCE_ALREADY_EXISTS`; Schema TypeBox inválido -> `400 VALIDATION_ERROR`; Error desconocido -> `500` sin filtrar stack trace ni detalles internos."
- **S8** — "Casos válidos e inválidos para los esquemas TypeBox de todos los endpoints declarados en `docs/API.md` (sin montar handlers ni HTTP de negocio)."
- **S9** — "Ejecuta `pnpm run test` y confirma que los nuevos tests fallan en RED (sin `skip`, `only` ni `todo`)."
- **S10** — "Haz el commit inicial de pruebas usando Conventional Commits (ej. `test(s1): add contract unit tests for domain, errors and schemas`)."
- **S11** — "NO implementes todavía `src/server/lib/errors.ts`, los esquemas TypeBox ni `src/server/features/reservations/domain.ts` (solo stubs mínimos de tipos/imports si Vitest/TS los exige para que el fallo sea de aserción y no de sintaxis; si los creas, que lancen `Not implemented`)."
- **S12** — "NO montes endpoints, NO toques migraciones/DB, NO agregues middlewares de sesión ni código de frontend."
- **S13** — "Al terminar, muestra solo: la rama activa, los archivos de test creados, la salida resumida de `pnpm run test` en RED y el hash del commit. Detente aquí para revisión antes de pasar a implementación (GREEN)."

Decisiones que la suite fija y que el contrato no declara explícitamente (D1–D5 aprobadas sin cambios antes de GREEN — ver L5):

- **D1 (aprobada)** — `docs/API.md` §2 no define código para una transición de estado inválida: la suite fija `INVALID_STATE_TRANSITION` (HTTP 409). Requiere fila nueva en `docs/API.md` §2 antes de GREEN (SPRINTS §5.2, §8.2). `LOCK_EXPIRED` (410) queda para el slice de S4 (confirmar un `LOCKED` vencido), no para la máquina de estados.
- **D2 (aprobada)** — Registro: `password` con longitud mínima 8; `fullName` y `phone` no vacíos; `email` con formato. `login` solo exige `password` no vacío.
- **D3 (aprobada)** — `POST /admin/fields/:fieldId/block`: `guestName` obligatorio; `guestPhone` y `notes` opcionales (columnas nullable en `docs/DATABASE.md` §3), aunque el ejemplo de `docs/API.md` §3.D muestre las tres.
- **D4 (aprobada)** — `PATCH /admin/reservations/:id/status` admite únicamente `status: "CANCELLED"` ("cancelar una reserva o liberar un bloqueo manual").
- **D5 (aprobada)** — Los esquemas viven en un único módulo compartido `src/server/lib/schemas.ts` ("esquemas TypeBox compartidos").
- **D6** — Horizonte: 14 días es el borde permitido ("no supere el horizonte máximo"); 15 días es inválido.
- **D7** — Superficie pública del Functional Core: `canTransition`, `assertTransition`, `validateSlotRange({startAt,endAt,now})`, `priceCentsForSlot({startAt,endAt,hourlyPriceCents})`, `isReferentialPrice(isPriceVerified)`.
- **D8** — `errorHandler` registra el error no controlado con `console.error` además de responder `500 INTERNAL_SERVER_ERROR`.

## Tasks

- T1 (S2, S3, S4, S5) — `tests/unit/domain.test.ts` (17 tests) — route: inline — commit: `119b4cb`
- T2 (S6, S7) — `tests/unit/errors.test.ts` (16 tests) — route: inline — commit: `119b4cb`
- T3 (S8) — `tests/unit/schemas.test.ts` (27 tests) — route: inline — commit: `119b4cb`
- T4 (S1, S11, S12) — stubs `Not implemented` en `lib/errors.ts`, `lib/schemas.ts`, `features/reservations/domain.ts` — route: inline — commit: `119b4cb`
- T5 (S9, S10) — RED observado y commit de tests — route: inline — commit: `119b4cb`
- T6 (D1–D5) — Contratos primero: `docs/API.md` §2 (fila `INVALID_STATE_TRANSITION` 409 y códigos ya exigidos por la suite) + precisiones D2–D4, y alineación de la ruta de esquemas (D5) en `ARCHITECTURE.md` y `docs/BACKEND.md` — route: inline — commit: `24da390`
- T7 (S3–S8, S11, S12) — GREEN: `src/server/lib/errors.ts`, `src/server/lib/schemas.ts`, `src/server/features/reservations/domain.ts` — route: inline — commit: `ab348d9`
- T8 (SPRINTS §2.7) — Puerta de PR: `pnpm run typecheck`, `pnpm run test` (S0 incluida), `pnpm run build` — route: inline — commit: evidencia en L6

## Log

- **L1** — Solicitud original del usuario: verbatim en `odd/tasks/s0-fundamentos.md` §Log L1 (fase RED de S1).
- **L2** — Respuesta del usuario ante los bloqueos: "Commitear en develop y luego ramificar" y "Entonces realiza S0". S0 se completó en `sprint/0-fundamentos` (commits `59152e9`, `557ec83`, `8132b54`, `e362326`, `3f00238`).
- **L3** — Evidencia RED: `pnpm run test` → `Test Files 3 failed | 1 passed (4)`, `Tests 60 failed | 5 passed (65)`; los 60 fallos son `Error: Not implemented` de los stubs; los 5 verdes son la suite de integración de S0. Sin `skip`, `only` ni `todo`. `pnpm run typecheck` → 16 archivos, 0 errores.
- **L4** — Interface nueva: `@sinclair/typebox` 0.34.52 añadido como dependencia (los tests importan `Value.Check`/`Value.Assert` del contrato).
- **L5** — Aprobación y orden del usuario: "Apruebo las decisiones D1, D2, D3, D4 y D5 sin cambios. Procede con la fase GREEN del Sprint 1 siguiendo `SPRINTS.md` (§1, §2, §4 S1 y §5.2)." Orden exigido: (1) ajuste de contratos en `docs/API.md` §2 con fila `INVALID_STATE_TRANSITION` (409) y precisiones D2–D4 sin ambigüedad, alineación de la ruta de esquemas (D5) en docs y commit separado de docs; (2) implementación mínima de `errors.ts`, `schemas.ts` y `domain.ts`; (3) puerta de PR (`typecheck`, `test`, `build`) y commit de implementación. Sin merge ni push a `main` ni a `DEVELOP`. Restricciones: prohibido modificar, relajar u omitir (`skip`/`todo`) los tests RED; sin rutas Hono, sin middlewares de sesión, sin migraciones SQL, sin frontend.
- **L6** — Evidencia GREEN (S1): `pnpm run typecheck` → 16 archivos, 0 errores, 0 warnings; `pnpm run test` → `Test Files 4 passed (4)`, `Tests 65 passed (65)` (60 tests de S1 + 5 de integración de S0 en verde); `pnpm run build` → `Complete!` con adaptador `@astrojs/node`. `git diff --name-only -- tests` vacío: la suite RED no se tocó. Commits de la rama `sprint/1-contracts-domain`: `119b4cb` (tests RED), `24da390` (docs/contratos), `ab348d9` (implementación); la rama queda pendiente de PR hacia `DEVELOP` (sin merge ni push).
- **L7** — Frontera de slice: los tres commits atómicos de S1 (tests, docs, implementación) quedan en la rama del sprint como unidades revisables; el tamaño acumulado de la rama supera las ~400 líneas por incluir la suite RED completa más su implementación, y se revisa por PR hacia `DEVELOP` en ese orden.
