# S2 — Slice `auth` (fase RED)

Sprint 2 de `SPRINTS.md` §4 S2: `tests/unit/password.test.ts` y `tests/integration/auth.test.ts` contra PostgreSQL 16 real. Fase 1 de 2: solo tests en RED, sin implementación de producción.
Rama `sprint/2-auth`, creada desde `develop` en `01e0fb9`.

## Specs

- **S1** — "Verifica que estés en `develop` en `01e0fb9` (árbol limpio, 4 archivos / 65 tests verdes)."
- **S2** — "Crea y cámbiate a la rama `sprint/2-auth` desde `develop`. No toques `odd/tasks/s1-contratos-dominio.md` ni borres ramas de sprints anteriores dentro de esta tarea."
- **S3** — "`tests/unit/password.test.ts` (unitario sin DB): scrypt: hash + verificación correcta pasa; contraseña incorrecta falla; dos hashes del mismo password producen salidas distintas (sal única)."
- **S4** — "`tests/integration/auth.test.ts` (obligatoriamente contra PostgreSQL 16 real en Docker; prohibido mockear DB o error `23505`)."
- **S5** — "Cita explícitamente en cada `describe`/`it` la sección del contrato cubierta (`docs/API.md` §A, `docs/BACKEND.md` §5.A, etc.)."
- **S6** — "`POST register`: `201` + cookie `pp_session` con los 4 flags (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) y vigencia de 30 días + perfil sin `password_hash`; email duplicado -> `409 RESOURCE_ALREADY_EXISTS` (vía `23505` real de Postgres); payload inválido (incluyendo password < 8 chars) -> `400 VALIDATION_ERROR`."
- **S7** — "`POST login`: credenciales válidas -> `200` + cookie `pp_session`; el valor guardado en `sessions.token_hash` corresponde al SHA-256 del token y nunca coincide con el token plano de la cookie; contraseña errada o email inexistente -> `401 UNAUTHORIZED`."
- **S8** — "`POST logout`: `204` y revocación real en DB (reutilizar la cookie anterior devuelve `401`)."
- **S9** — "`GET me`: sin cookie -> `401`; con sesión válida -> `200` con perfil sin `password_hash`; con sesión expirada en DB (`expires_at <= NOW()`) -> `401`."
- **S10** — "Middleware `same-origin`: valida exactamente el contrato definido en `docs/BACKEND.md` para peticiones mutadoras con origen válido vs. origen cruzado/inválido."
- **S11** — "Limpieza de registros de prueba en Postgres para mantener la suite idempotente."
- **S12** — "Ejecuta `pnpm run test` y confirma que los 65 tests previos (S0 + S1) siguen en GREEN y que toda la suite nueva de S2 falla en RED (prohibido `skip`, `only`, `todo` o aserciones relajadas)."
- **S13** — "Registra en `odd/tasks/s2-auth.md` (sección `Decisiones`) cualquier punto que requiera mi visto bueno antes de GREEN (por ejemplo: normalización de email, manejo del flag `Secure` en local/tests, comportamiento de `logout` sin sesión o códigos de error de `same-origin`). Si alguna decisión implica añadir/ajustar algo en `docs/API.md` o `docs/BACKEND.md`, márcala explícitamente como bloqueante por `SPRINTS.md` §5.2."
- **S14** — "Haz el commit de tests RED con Conventional Commits (`test(s2): add RED unit and integration tests for auth slice`)."
- **S15** — "NO implementes todavía `src/server/features/auth/*`, `src/server/lib/{password,session}.ts` ni `src/server/middleware/{auth,same-origin}.ts` (si necesitas stubs mínimos para que los tests fallen por aserción/HTTP y no por error de importación, que lancen `Not implemented`)." / "NO toques módulos fuera de S2 (`catalog`, `reservations`, `admin`, `events`, frontend ni migraciones SQL)." / "NO hagas push ni abras PR todavía."
- **S16** — "Al terminar, muestra solo: rama activa, archivos creados, resumen de `pnpm run test` (S0+S1 GREEN / S2 RED), hash del commit y lista de decisiones en `odd/tasks/s2-auth.md` para revisión antes de GREEN. Detente aquí."

## Decisiones

Puntos que requieren visto bueno antes de GREEN. La columna "Docs" indica si la decisión
implica añadir/ajustar `docs/API.md` o `docs/BACKEND.md` (bloqueante por `SPRINTS.md` §5.2).

**Estado: D1–D9 aprobadas por el usuario (ver L5) antes de la fase GREEN.**

- **D1 (aprobada) — Normalización de email. Docs: SÍ (BLOQUEANTE, `docs/API.md` §3.A).** Precisión de implementación del usuario (L5): aplicar `trim().toLowerCase()` al email.
  `register` y `login` normalizan el email a minúsculas (`toLowerCase()`) antes de persistir y de buscar;
  el `UNIQUE` de `users.email` y los duplicados se evalúan sobre el email normalizado. La suite fija:
  register con `...@Ejemplo.COM` devuelve/guarda `...@ejemplo.com`; un segundo register con el mismo
  email en minúsculas responde `409 RESOURCE_ALREADY_EXISTS`; login con distinta capitalización responde `200`.
  Antes de GREEN hay que añadir la regla a `docs/API.md` §3.A.

- **D2 (aprobada) — Flag `Secure` en local/tests. Docs: SÍ (BLOQUEANTE, `docs/BACKEND.md` §5.A).** Aprobada manteniendo `Secure` siempre presente para conservar intactos los tests RED.
  La suite exige los 4 flags (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) y `Max-Age=2592000`
  en toda cookie `pp_session`, incluida la emitida en tests sobre `http://localhost`.
  `docs/BACKEND.md` §5.A.3 dice "`Secure` (en producción)", lo que contradice `docs/API.md` §1 y
  `SPRINTS.md` §4 S2; hay que resolver el texto en `docs/BACKEND.md` §5.A antes de GREEN
  (propuesta: `Secure` siempre presente).

- **D3 (aprobada) — TTL de la sesión en DB. Docs: SÍ (BLOQUEANTE, `docs/BACKEND.md` §5.A).**
  `sessions.expires_at` se fija en `NOW() + 30 días`, alineado con `Max-Age=2592000` de la cookie.
  `docs/BACKEND.md` §5.A solo menciona el `Max-Age` de la cookie; falta documentar el TTL de `sessions`.

- **D4 (aprobada) — `logout` sin sesión y limpieza de cookie. Docs: NO (derivado de `docs/API.md` §3.A).**
  `POST /auth/logout` sin `pp_session` válida responde `401 UNAUTHORIZED` (la sección lo declara
  "Auth: Requerida") en lugar de `204` idempotente. Con sesión válida responde `204` con cuerpo vacío
  y limpia la cookie (`pp_session=` vacío con `Max-Age=0`). La suite verifica que la sesión deja de estar
  activa en DB (`expires_at > NOW()` no devuelve filas) y que reutilizar la cookie anterior da `401`.

- **D5 (aprobada) — Reglas del middleware `same-origin`. Docs: SÍ (BLOQUEANTE, `docs/BACKEND.md` §3/§5).** Precisión de implementación del usuario (L5): resolver el origen esperado soportando `APP_ORIGIN` o cabeceras `X-Forwarded-Proto`/`X-Forwarded-Host` detrás de proxy reverso, con fallback a `new URL(c.req.url).origin`.
  `docs/BACKEND.md` solo nombra `same-origin.ts` ("Protección CSRF / Same-Origin para mutaciones") sin
  definir el contrato. La suite fija: (a) aplica solo a métodos mutadores (`POST`, `PUT`, `PATCH`, `DELETE`);
  (b) exige `Origin` presente e idéntico al origen del request (`new URL(request.url).origin`);
  (c) `Origin` ausente, `Origin: null` o distinto → `403 FORBIDDEN` con el cuerpo estándar de
  `docs/API.md` §2 y sin ejecutar el handler; (d) `GET`, `HEAD` y `OPTIONS` no se bloquean.
  Requiere añadir la regla a `docs/BACKEND.md` antes de GREEN.

- **D6 (aprobada) — Respuesta única para credenciales inválidas en `login`. Docs: SÍ (BLOQUEANTE si se documenta como contrato, `docs/API.md` §3.A).**
  Contraseña errada y email inexistente devuelven exactamente el mismo cuerpo `401 UNAUTHORIZED`
  (mismo `code` y mismo `message`) para no filtrar si el email existe. La suite compara ambos cuerpos
  y exige que sean iguales. Conviene precisarlo en `docs/API.md` §3.A antes de GREEN.

- **D7 (aprobada) — Forma del perfil en las respuestas. Docs: NO.**
  La suite exige para `register` y `login` los campos documentados (`id`, `fullName`, `email`, `phone`, `role`)
  y la ausencia de `password_hash` (verificando además que el hash almacenado no aparece en el JSON).
  Para `me` exige los campos documentados (`id`, `fullName`, `role`) y la ausencia de `password_hash`,
  sin prohibir claves extra no sensibles.

- **D8 (aprobada) — Serialización de archivos de integración. Informativa, sin cambio de contrato.**
  `tests/integration/db/migrations.test.ts` (S0) hace `DROP SCHEMA ... CASCADE` en `beforeAll`; al añadir
  `tests/integration/auth.test.ts` sobre la misma base `*_test`, se activa `fileParallelism: false` en
  `vitest.config.ts` para evitar carreras entre archivos. La suite de S0 no se modifica.

- **D9 (aprobada) — Superficie de `src/server/lib/password.ts`. Docs: NO.**
  La suite unitaria fija `hashPassword(password: string): Promise<string>` y
  `verifyPassword(password: string, storedHash: string): Promise<boolean>`; el formato del hash
  (sal + derivación scrypt) queda a libre elección de la implementación GREEN.

## Tasks

- T1 (S1, S2) — Verificación de `develop` en `01e0fb9` (4 archivos / 65 tests verdes) y rama `sprint/2-auth` — route: inline — commit: evidencia en L2
- T2 (S13) — Tracker `odd/tasks/s2-auth.md` con Specs, Decisiones, Tasks y Log — route: inline — commit: `d6a80eb`
- T3 (S3, D9) — Stub `Not implemented` de `src/server/lib/password.ts` + `tests/unit/password.test.ts` (3 tests) — route: inline — commit: `d6a80eb`
- T4 (S4–S11, D8) — `tests/integration/auth.test.ts` (16 tests) contra Postgres real + `fileParallelism: false` — route: inline — commit: `d6a80eb`
- T5 (S12) — Evidencia RED: S0+S1 en GREEN, S2 en RED — route: inline — commit: evidencia en L3 y L4
- T6 (S14, S15) — Commit de tests RED — route: inline — commit: `d6a80eb` (`d6a80eb2de3f5d97faaf62a9fc09cdec61b7bf72`)
- T7 (S13, S16) — Registro de evidencia y hash en el tracker — route: inline — commit: evidencia en L4
- T8 (D1, D6) — Contratos primero: `docs/API.md` §3.A (normalización de email y `401 UNAUTHORIZED` idéntico sin enumeración) — route: inline — commit: `e311808`
- T9 (D2, D3, D5) — Contratos primero: `docs/BACKEND.md` §3 (contrato `same-origin`) y §5.A (`Secure` siempre presente, `expires_at = NOW() + 30 días`) — route: inline — commit: `e311808`
- T10 (D1–D9) — Aprobación registrada en este tracker — route: inline — commit: `e311808`
- T11 (SPRINTS §4 S2) — GREEN: `lib/password.ts`, `lib/session.ts`, `middleware/{auth,same-origin}.ts`, `features/auth/*`, `db/client.ts` y montaje en `src/server/app.ts` — route: inline — commit: `ad4c382`
- T12 (SPRINTS §2.6, §2.7) — Puerta completa: `typecheck`, `test` (84 tests, diferencial S0+S1 en verde) y `build` — route: inline — commit: evidencia en L7

## Log

- **L1** — Solicitud original del usuario:

  > Lee `SPRINTS.md` (§1, §2 y §4 S2), `ARCHITECTURE.md`, `docs/API.md` (§2 y §A), `docs/DATABASE.md` (tablas `users` y `sessions`) y `docs/BACKEND.md` (§5.A y §6). Inspecciona el estado actual de `src/server/lib/errors.ts`, `src/server/lib/schemas.ts`, `src/pages/_api/[...path].ts` y la configuración de tests de integración de S0 antes de escribir código.
  >
  > Objetivo — Sprint 2: Slice `auth` (Fase 1 de 2: solo tests en RED).
  >
  > 1. Preparación de rama:
  >    - Verifica que estés en `develop` en `01e0fb9` (árbol limpio, 4 archivos / 65 tests verdes).
  >    - Crea y cámbiate a la rama `sprint/2-auth` desde `develop`. No toques `odd/tasks/s1-contratos-dominio.md` ni borres ramas de sprints anteriores dentro de esta tarea.
  >
  > 2. Crea el tracker `odd/tasks/s2-auth.md` y escribe únicamente la suite de tests RED derivada 1:1 de los contratos:
  >    - `tests/unit/password.test.ts` (unitario sin DB):
  >      - scrypt: hash + verificación correcta pasa; contraseña incorrecta falla; dos hashes del mismo password producen salidas distintas (sal única).
  >    - `tests/integration/auth.test.ts` (obligatoriamente contra PostgreSQL 16 real en Docker; prohibido mockear DB o error `23505`):
  >      - Cita explícitamente en cada `describe`/`it` la sección del contrato cubierta (`docs/API.md` §A, `docs/BACKEND.md` §5.A, etc.).
  >      - `POST register`: `201` + cookie `pp_session` con los 4 flags (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) y vigencia de 30 días + perfil sin `password_hash`; email duplicado -> `409 RESOURCE_ALREADY_EXISTS` (vía `23505` real de Postgres); payload inválido (incluyendo password < 8 chars) -> `400 VALIDATION_ERROR`.
  >      - `POST login`: credenciales válidas -> `200` + cookie `pp_session`; el valor guardado en `sessions.token_hash` corresponde al SHA-256 del token y nunca coincide con el token plano de la cookie; contraseña errada o email inexistente -> `401 UNAUTHORIZED`.
  >      - `POST logout`: `204` y revocación real en DB (reutilizar la cookie anterior devuelve `401`).
  >      - `GET me`: sin cookie -> `401`; con sesión válida -> `200` con perfil sin `password_hash`; con sesión expirada en DB (`expires_at <= NOW()`) -> `401`.
  >      - Middleware `same-origin`: valida exactamente el contrato definido en `docs/BACKEND.md` para peticiones mutadoras con origen válido vs. origen cruzado/inválido.
  >      - Limpieza de registros de prueba en Postgres para mantener la suite idempotente.
  >
  > 3. Verificación RED y decisiones:
  >    - Ejecuta `pnpm run test` y confirma que los 65 tests previos (S0 + S1) siguen en GREEN y que toda la suite nueva de S2 falla en RED (prohibido `skip`, `only`, `todo` o aserciones relajadas).
  >    - Registra en `odd/tasks/s2-auth.md` (sección `Decisiones`) cualquier punto que requiera mi visto bueno antes de GREEN (por ejemplo: normalización de email, manejo del flag `Secure` en local/tests, comportamiento de `logout` sin sesión o códigos de error de `same-origin`). Si alguna decisión implica añadir/ajustar algo en `docs/API.md` o `docs/BACKEND.md`, márcala explícitamente como bloqueante por `SPRINTS.md` §5.2.
  >    - Haz el commit de tests RED con Conventional Commits (`test(s2): add RED unit and integration tests for auth slice`).
  >
  > Restricciones estrictas:
  > - NO implementes todavía `src/server/features/auth/*`, `src/server/lib/{password,session}.ts` ni `src/server/middleware/{auth,same-origin}.ts` (si necesitas stubs mínimos para que los tests fallen por aserción/HTTP y no por error de importación, que lancen `Not implemented`).
  > - NO toques módulos fuera de S2 (`catalog`, `reservations`, `admin`, `events`, frontend ni migraciones SQL).
  > - NO hagas push ni abras PR todavía.
  > - Al terminar, muestra solo: rama activa, archivos creados, resumen de `pnpm run test` (S0+S1 GREEN / S2 RED), hash del commit y lista de decisiones en `odd/tasks/s2-auth.md` para revisión antes de GREEN. Detente aquí.

- **L2** — Estado inicial verificado: `develop` en `01e0fb9` (merge PR #2), árbol limpio, `pnpm run test` → `Test Files 4 passed (4)`, `Tests 65 passed (65)`; contenedor `pichanga-point-db` (Postgres 16) healthy en el puerto 5435. Inspección previa: `src/server/app.ts` solo monta `basePath('/_api/v1')` con `notFound` 404 vacío; `src/server/lib/errors.ts` y `src/server/lib/schemas.ts` completos de S1; `src/pages/_api/[...path].ts` delega en `app.fetch`; `vitest.config.ts` no serializa archivos y `tests/integration/db/migrations.test.ts` hace `DROP SCHEMA ... CASCADE` en `beforeAll`. Rama `sprint/2-auth` creada desde `develop`.
- **L3** — Evidencia RED: `pnpm run test` → `Test Files 2 failed | 4 passed (6)`, `Tests 19 failed | 65 passed (84)`; S0+S1 (65) en GREEN y los 19 tests nuevos de S2 (16 de integración + 3 unitarios) en RED. Los 16 fallos de integración son `AssertionError: expected 404 to be 201/401/403/400` (la app de S1 solo responde 404 vacío) y los 3 unitarios son `Error: Not implemented` del stub `src/server/lib/password.ts`. Sin `skip`, `only` ni `todo`. `pnpm run typecheck` → 19 archivos, 0 errores, 0 warnings, 0 hints. Segunda ejecución de `pnpm run test` idéntica (suite idempotente; limpieza por prefijo `s2-auth-%`). `fileParallelism: false` en `vitest.config.ts` deja `maxWorkers = 1` y evita carreras con el `DROP SCHEMA` de S0.
- **L4** — Commit de tests RED en la rama `sprint/2-auth`: `d6a80eb` (`d6a80eb2de3f5d97faaf62a9fc09cdec61b7bf72`) con mensaje `test(s2): add RED unit and integration tests for auth slice`. Incluye `tests/unit/password.test.ts`, `tests/integration/auth.test.ts`, el stub `Not implemented` de `src/server/lib/password.ts`, `fileParallelism: false` en `vitest.config.ts` y este tracker. Sin push ni PR; `odd/tasks/s1-contratos-dominio.md` intacto y ramas de sprints anteriores conservadas. Queda pendiente el visto bueno de las decisiones D1–D9 (D1, D2, D3, D5 y D6 bloqueantes por `SPRINTS.md` §5.2) antes de GREEN.
- **L5** — Aprobación y orden del usuario para GREEN:

  > Apruebo las decisiones D1 a D9 (manteniendo D2 con `Secure` siempre presente para conservar intactos los tests RED, con dos precisiones de implementación que no alteran los tests: en D1 aplicar `trim().toLowerCase()` al email, y en D5 resolver el origen esperado soportando `APP_ORIGIN` o cabeceras `X-Forwarded-Proto`/`X-Forwarded-Host` detrás de proxy reverso con fallback a `new URL(c.req.url).origin`).
  >
  > Procede con la fase GREEN del Sprint 2 en la rama `sprint/2-auth` siguiendo `SPRINTS.md` (§1, §2, §4 S2 y §5.2).
  >
  > Ejecuta estrictamente en este orden:
  >
  > 1. Actualización de contratos y tracker (commit separado antes de implementar):
  >    - `docs/API.md` §3.A: documenta D1 (normalización de email a minúsculas en `register`/`login`) y D6 (`401 UNAUTHORIZED` idéntico en `code` y `message` para contraseña errada o email inexistente, sin enumeración).
  >    - `docs/BACKEND.md` (§3 y §5.A): documenta D2 (`Secure` siempre presente en `pp_session`), D3 (`sessions.expires_at = NOW() + 30 días` alineado con `Max-Age=2592000`) y D5 (contrato de `same-origin` para `POST/PUT/PATCH/DELETE`, exigiendo `Origin` igual al origen efectivo y devolviendo `403 FORBIDDEN` si falta, es `null` o es cruzado; `GET/HEAD/OPTIONS` pasan).
  >    - Marca D1–D9 como aprobadas en `odd/tasks/s2-auth.md`.
  >    - Commit de documentación/contratos (ej. `docs(s2): align API and backend contracts with approved auth decisions`).
  >
  > 2. Implementación mínima del slice `auth` para pasar todos los tests a GREEN:
  >    - `src/server/lib/password.ts`: `hashPassword` y `verifyPassword` usando `node:crypto` `scrypt` con sal aleatoria única por hash y comparación en tiempo constante (`timingSafeEqual`).
  >    - `src/server/lib/session.ts`: generación de token aleatorio de 32 bytes, almacenamiento exclusivo de su hash SHA-256 en `sessions` con `expires_at = NOW() + 30 days`, serialización/limpieza de cookie `pp_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=2592000` / `Max-Age=0`) y revocación/consulta filtrando `expires_at > NOW()`.
  >    - `src/server/middleware/same-origin.ts`: validación de `Origin` en métodos mutadores según D5.
  >    - `src/server/middleware/auth.ts`: lectura de cookie `pp_session`, validación en PostgreSQL e inyección del usuario autenticado en el contexto de Hono.
  >    - `src/server/features/auth/*`: handlers de `register`, `login`, `logout` y `me` conectados al puente Hono en `/_api/v1/auth/*` reutilizando `src/server/lib/schemas.ts` y `src/server/lib/errors.ts`.
  >
  > 3. Verificación completa y cierre local de `sprint/2-auth`:
  >    - Ejecuta la puerta completa: `pnpm run typecheck`, `pnpm run test` (los 84 tests en GREEN contra PostgreSQL 16 real) y `pnpm run build`.
  >    - Verifica el diferencial (`SPRINTS.md` §2.6): los tests de S0 y S1 siguen en verde sin regresiones.
  >    - Haz el commit de implementación con Conventional Commits (ej. `feat(s2): implement auth slice, session management and same-origin middleware`).
  >    - Actualiza el checklist de Definición de Hecho en `odd/tasks/s2-auth.md`.
  >    - NO hagas push, merge ni abras PR todavía; déjalo listo en `sprint/2-auth` para revisión.
  >
  > Restricciones estrictas:
  > - PROHIBIDO modificar, relajar, omitir (`skip`/`only`/`todo`) o debilitar cualquiera de los 19 tests RED ni los 65 tests previos. Si surge una contradicción real con el contrato, detente y repórtalo.
  > - NO toques módulos fuera de S2 (`catalog`, `reservations`, `admin`, `events`, frontend ni migraciones SQL).
  > - Al terminar, muestra solo: archivos creados/modificados, resultados de `typecheck` / `test` / `build`, hashes de los commits generados y el checklist de Definición de Hecho de S2.
- **L6** — Contratos primero (commit separado antes de implementar): `e311808` (`e311808edb05acaec486049b60c55edf0c7a5d70`) con mensaje `docs(s2): align API and backend contracts with approved auth decisions`. Incluye `docs/API.md` §3.A (D1 normalización `trim().toLowerCase()` en register/login y D6 `401 UNAUTHORIZED` idéntico sin enumeración), `docs/BACKEND.md` §3 (contrato `same-origin` D5 con `APP_ORIGIN` / `X-Forwarded-Proto`+`X-Forwarded-Host` / `new URL(c.req.url).origin`) y §5.A (D2 `Secure` siempre presente, D3 `expires_at = NOW() + 30 días`), y la aprobación D1–D9 en este tracker.
- **L7** — Evidencia GREEN y puerta completa (SPRINTS.md §2.6, §2.7): `pnpm run typecheck` → 28 archivos, 0 errores, 0 warnings, 0 hints; `pnpm run test` → `Test Files 6 passed (6)`, `Tests 84 passed (84)` contra PostgreSQL 16 real (`pichanga-point-db` en 5435); diferencial S0+S1 → `Test Files 4 passed (4)`, `Tests 65 passed (65)` sin regresiones; `pnpm run build` → `Complete!` con adaptador `@astrojs/node`. `git diff --name-only e7b831b -- tests vitest.config.ts` vacío: ni los 19 tests RED ni los 65 previos se modificaron. Sin cambios en `catalog`, `reservations`, `admin`, `events`, frontend ni migraciones SQL. Commit de implementación: `ad4c382` (`ad4c38242141aae5044b34ea845e85161bd7889b`) con mensaje `feat(s2): implement auth slice, session management and same-origin middleware`.

## Definición de Hecho (SPRINTS.md §2)

- [x] Tests RED escritos primero y commiteados antes que la implementación (`d6a80eb` antes de `e311808` y `ad4c382`).
- [x] Todos los tests del sprint en GREEN contra Postgres real: 84/84 (19 de S2 + 65 de S0/S1).
- [ ] `typecheck` + `test` + `build` verdes en CI de la rama del sprint — local verde; CI pendiente porque se pidió no hacer push ni PR.
- [x] Cero modificaciones de módulos fuera del alcance del sprint.
- [x] `docs/API.md` y `docs/BACKEND.md` actualizados con las decisiones aprobadas D1, D2, D3, D5 y D6.
- [ ] PR abierto hacia `DEVELOP` con el diff revisable y el checklist marcado — diferido por instrucción del usuario; rama `sprint/2-auth` lista para revisión local.
