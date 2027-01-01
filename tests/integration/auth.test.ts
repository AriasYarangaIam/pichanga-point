/**
 * Sprint 2 — Slice `auth` (SPRINTS.md §4 S2, fase RED).
 *
 * Contrato cubierto, citado por describe/it:
 *  - `docs/API.md` §2: respuesta exitosa `{ data }` y error `{ error: { code, message } }`.
 *  - `docs/API.md` §3.A: register, login, logout y me.
 *  - `docs/API.md` §1 y `docs/BACKEND.md` §3: same-origin sin CORS, protege mutaciones.
 *  - `docs/BACKEND.md` §5.A: token de 32 bytes, SHA-256 en `sessions`, cookie `pp_session`
 *    con `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` y `Max-Age=2592000` (30 días);
 *    el middleware valida `expires_at > NOW()`.
 *  - `docs/DATABASE.md` §3: tablas `users` (email UNIQUE -> `23505` real) y `sessions`.
 *
 * SPRINTS.md §2.5: corre contra PostgreSQL 16 real en Docker; ni la base de datos ni
 * el error `23505` se mockean. Limpieza por prefijo `s2-auth-` en `afterEach`/`afterAll`.
 */
import { createHash, randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { app } from '../../src/server/app.ts';
import { applyMigrations, resolveDatabaseUrl } from '../../src/server/db/migrate.ts';

const APP_ORIGIN = 'http://localhost';
const API_BASE = `${APP_ORIGIN}/_api/v1/auth`;
const SESSION_COOKIE = 'pp_session';
const SESSION_MAX_AGE_SECONDS = 2_592_000; // 30 días (docs/BACKEND.md §5.A.3)
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;
const TEST_EMAIL_PREFIX = 's2-auth-';
const RUN_ID = randomUUID().slice(0, 8);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

const databaseUrl = resolveDatabaseUrl();
let client: Client;

interface ErrorBody {
  error: { code: string; message: string };
}

interface ProfileData {
  id: string;
  fullName: string;
  email?: string;
  phone?: string;
  role: string;
}

interface ProfileBody {
  data: ProfileData;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string;
  role: string;
}

interface SessionRow {
  token_hash: string;
  expires_at: Date;
}

interface CookieAttributes {
  value: string;
  attributes: Map<string, string | true>;
}

interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

interface RequestOptions {
  method: string;
  body?: unknown;
  cookie?: string;
  origin?: string | null;
}

function buildHeaders(options: RequestOptions): Record<string, string> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.cookie !== undefined) headers.Cookie = `${SESSION_COOKIE}=${options.cookie}`;
  if (options.origin !== undefined && options.origin !== null) headers.Origin = options.origin;
  return headers;
}

async function callApi(path: string, options: RequestOptions): Promise<Response> {
  return app.request(`${API_BASE}${path}`, {
    method: options.method,
    headers: buildHeaders(options),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

/** Las mutaciones llevan por defecto el `Origin` del request (`same-origin`). */
function post(
  path: string,
  options: { body?: unknown; cookie?: string; origin?: string | null } = {},
): Promise<Response> {
  const { origin = APP_ORIGIN, ...rest } = options;
  return callApi(path, { method: 'POST', origin, ...rest });
}

function get(
  path: string,
  options: { cookie?: string; origin?: string | null } = {},
): Promise<Response> {
  return callApi(path, { method: 'GET', ...options });
}

function readSetCookie(response: Response, name: string): CookieAttributes {
  const headers = response.headers.getSetCookie();
  const raw = headers.find((entry) => entry.trim().startsWith(`${name}=`));
  if (raw === undefined) {
    throw new Error(
      `Se esperaba la cookie ${name} en Set-Cookie; recibidas: ${headers.join(' | ') || '(ninguna)'}`,
    );
  }

  const parts = raw.split(';').map((part) => part.trim());
  const nameValue = parts[0] ?? '';
  const separator = nameValue.indexOf('=');
  const value = separator === -1 ? '' : nameValue.slice(separator + 1);
  const attributes = new Map<string, string | true>();
  for (const part of parts.slice(1)) {
    if (part.length === 0) continue;
    const eq = part.indexOf('=');
    if (eq === -1) attributes.set(part.toLowerCase(), true);
    else attributes.set(part.slice(0, eq).toLowerCase(), part.slice(eq + 1));
  }
  return { value, attributes };
}

/** `docs/BACKEND.md` §5.A.3: cookie `pp_session` con los 4 flags y `Max-Age=2592000`. */
function expectSessionCookie(response: Response): CookieAttributes {
  const cookie = readSetCookie(response, SESSION_COOKIE);
  expect(cookie.value).toMatch(TOKEN_PATTERN);
  expect(cookie.attributes.get('httponly')).toBe(true);
  expect(cookie.attributes.get('secure')).toBe(true);
  expect(String(cookie.attributes.get('samesite') ?? '').toLowerCase()).toBe('lax');
  expect(cookie.attributes.get('path')).toBe('/');
  expect(cookie.attributes.get('max-age')).toBe(String(SESSION_MAX_AGE_SECONDS));
  return cookie;
}

async function expectError(response: Response, status: number, code: string): Promise<ErrorBody> {
  expect(response.status).toBe(status);
  const body = (await response.json()) as ErrorBody;
  expect(Object.keys(body)).toEqual(['error']);
  expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe('string');
  expect(body.error.message.length).toBeGreaterThan(0);
  return body;
}

async function readProfile(response: Response, expectedStatus: number): Promise<ProfileBody> {
  expect(response.status).toBe(expectedStatus);
  const body = (await response.json()) as ProfileBody;
  expect(Object.keys(body)).toEqual(['data']);
  expect(body.data).not.toHaveProperty('password_hash');
  return body;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function uniqueEmail(label: string): string {
  return `${TEST_EMAIL_PREFIX}${label}-${RUN_ID}@ejemplo.com`;
}

function registerPayload(email: string, overrides: Partial<RegisterInput> = {}): RegisterInput {
  return {
    fullName: 'Carlos Mendoza',
    email,
    phone: '+51987654321',
    password: 'contrasena-larga',
    ...overrides,
  };
}

async function cleanupTestUsers(): Promise<void> {
  await client.query('DELETE FROM users WHERE email LIKE $1', [`${TEST_EMAIL_PREFIX}%`]);
}

async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const result = await client.query<UserRow>(
    `SELECT id, email, password_hash, full_name, phone, role
       FROM users
      WHERE email = $1`,
    [email],
  );
  return result.rows[0];
}

async function countTestUsers(): Promise<number> {
  const result = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM users WHERE email LIKE $1',
    [`${TEST_EMAIL_PREFIX}%`],
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function findSessionsForEmail(email: string): Promise<SessionRow[]> {
  const result = await client.query<SessionRow>(
    `SELECT s.token_hash, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE u.email = $1
      ORDER BY s.created_at, s.id`,
    [email],
  );
  return result.rows;
}

async function countActiveSessionsForToken(tokenHash: string): Promise<number> {
  const result = await client.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM sessions
      WHERE token_hash = $1 AND expires_at > NOW()`,
    [tokenHash],
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function registerUser(
  email: string,
  overrides: Partial<RegisterInput> = {},
): Promise<{
  response: Response;
  body: ProfileBody;
  cookie: CookieAttributes;
  payload: RegisterInput;
}> {
  const payload = registerPayload(email, overrides);
  const response = await post('/register', { body: payload });
  const body = await readProfile(response, 201);
  const cookie = expectSessionCookie(response);
  return { response, body, cookie, payload };
}

beforeAll(async () => {
  client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const current = await client.query<{ db: string }>('SELECT current_database() AS db');
  const dbName = current.rows[0]?.db ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(`Este test solo puede ejecutarse sobre una base *_test (actual: ${dbName})`);
  }
  await applyMigrations(client);
  await cleanupTestUsers();
}, 60_000);

afterEach(async () => {
  await cleanupTestUsers();
});

afterAll(async () => {
  await cleanupTestUsers();
  await client.end();
});

describe('docs/API.md §3.A y docs/BACKEND.md §5.A — POST /_api/v1/auth/register', () => {
  it('docs/API.md §3.A y docs/BACKEND.md §5.A: 201 con perfil sin password_hash y cookie pp_session con los 4 flags y 30 días', async () => {
    const email = uniqueEmail('register');
    const payload = registerPayload(email);
    const response = await post('/register', { body: payload });
    const body = await readProfile(response, 201);

    expect(body.data.id).toMatch(UUID_PATTERN);
    expect(body.data.fullName).toBe(payload.fullName);
    expect(body.data.email).toBe(email);
    expect(body.data.phone).toBe(payload.phone);
    expect(body.data.role).toBe('PLAYER');

    const cookie = expectSessionCookie(response);

    const user = await findUserByEmail(email);
    if (user === undefined) throw new Error('El registro no persistió el usuario en Postgres');
    expect(user.id).toBe(body.data.id);
    expect(user.email).toBe(email);
    expect(user.full_name).toBe(payload.fullName);
    expect(user.phone).toBe(payload.phone);
    expect(user.role).toBe('PLAYER');
    expect(user.password_hash).not.toBe(payload.password);
    expect(user.password_hash).not.toContain(payload.password);
    expect(JSON.stringify(body)).not.toContain(user.password_hash);

    const sessions = await findSessionsForEmail(email);
    expect(sessions).toHaveLength(1);
    const session = sessions[0];
    if (session === undefined) throw new Error('El registro no persistió la sesión en Postgres');
    expect(session.token_hash).toBe(sha256Hex(cookie.value));
    expect(session.token_hash).not.toBe(cookie.value);
    const expiresInMs = session.expires_at.getTime() - Date.now();
    expect(expiresInMs).toBeGreaterThan(SESSION_MAX_AGE_MS - 24 * 60 * 60 * 1000);
    expect(expiresInMs).toBeLessThanOrEqual(SESSION_MAX_AGE_MS + 60_000);
  });

  it('docs/API.md §3.A y docs/DATABASE.md §3: email duplicado -> 409 RESOURCE_ALREADY_EXISTS (23505 real de Postgres)', async () => {
    const email = uniqueEmail('duplicate');
    await registerUser(email);

    const duplicateResponse = await post('/register', {
      body: registerPayload(email, { fullName: 'Otro Jugador', phone: '+51911111111' }),
    });

    await expectError(duplicateResponse, 409, 'RESOURCE_ALREADY_EXISTS');
    expect(await countTestUsers()).toBe(1);
    const user = await findUserByEmail(email);
    expect(user?.full_name).toBe('Carlos Mendoza');
  });

  it('docs/API.md §3.A (D1): normaliza el email a minúsculas y detecta duplicados sin distinguir mayúsculas', async () => {
    const lowercaseEmail = uniqueEmail('case');
    const mixedCaseEmail = lowercaseEmail.replace('@ejemplo.com', '@Ejemplo.COM');

    const first = await post('/register', { body: registerPayload(mixedCaseEmail) });
    const firstBody = await readProfile(first, 201);
    expect(firstBody.data.email).toBe(lowercaseEmail);

    const stored = await findUserByEmail(lowercaseEmail);
    expect(stored?.email).toBe(lowercaseEmail);

    const duplicate = await post('/register', { body: registerPayload(lowercaseEmail) });
    await expectError(duplicate, 409, 'RESOURCE_ALREADY_EXISTS');
    expect(await countTestUsers()).toBe(1);

    const login = await post('/login', {
      body: { email: mixedCaseEmail, password: 'contrasena-larga' },
    });
    const loginBody = await readProfile(login, 200);
    expect(loginBody.data.email).toBe(lowercaseEmail);
  });

  it('docs/API.md §3.A: password de 7 caracteres (menor que el mínimo de 8) -> 400 VALIDATION_ERROR sin persistir usuario', async () => {
    const email = uniqueEmail('short-password');
    const response = await post('/register', {
      body: registerPayload(email, { password: '1234567' }),
    });

    await expectError(response, 400, 'VALIDATION_ERROR');
    expect(await countTestUsers()).toBe(0);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('docs/API.md §3.A: payload inválido (email inválido o campo obligatorio ausente) -> 400 VALIDATION_ERROR sin persistir usuario', async () => {
    const invalidEmail = await post('/register', {
      body: registerPayload('no-es-un-email'),
    });
    await expectError(invalidEmail, 400, 'VALIDATION_ERROR');

    const missingPhone = await post('/register', {
      body: {
        fullName: 'Carlos Mendoza',
        email: uniqueEmail('missing-phone'),
        password: 'contrasena-larga',
      },
    });
    await expectError(missingPhone, 400, 'VALIDATION_ERROR');
    expect(await countTestUsers()).toBe(0);
  });
});

describe('docs/API.md §3.A y docs/BACKEND.md §5.A — POST /_api/v1/auth/login', () => {
  it('docs/API.md §3.A y docs/BACKEND.md §5.A: credenciales válidas -> 200 + cookie y sessions.token_hash = SHA-256 del token', async () => {
    const email = uniqueEmail('login');
    const registered = await registerUser(email, {
      fullName: 'Ana Torres',
      phone: '+51922222222',
    });

    const response = await post('/login', {
      body: { email, password: 'contrasena-larga' },
    });
    const body = await readProfile(response, 200);
    const cookie = expectSessionCookie(response);

    expect(body.data.id).toBe(registered.body.data.id);
    expect(body.data.fullName).toBe('Ana Torres');
    expect(body.data.email).toBe(email);
    expect(body.data.phone).toBe('+51922222222');
    expect(body.data.role).toBe('PLAYER');
    expect(cookie.value).not.toBe(registered.cookie.value);

    const user = await findUserByEmail(email);
    if (user === undefined) throw new Error('El usuario de login no está en Postgres');
    expect(JSON.stringify(body)).not.toContain(user.password_hash);

    const sessions = await findSessionsForEmail(email);
    expect(sessions).toHaveLength(2); // register + login: login genera una nueva entrada
    const loginHash = sha256Hex(cookie.value);
    const loginSession = sessions.find((session) => session.token_hash === loginHash);
    expect(loginSession).toBeDefined();
    expect(loginHash).not.toBe(cookie.value);
    expect(loginSession?.token_hash).not.toBe(cookie.value);
  });

  it('docs/API.md §3.A (D6): contraseña errada o email inexistente -> 401 UNAUTHORIZED con la misma respuesta', async () => {
    const email = uniqueEmail('bad-credentials');
    await registerUser(email);
    expect(await findSessionsForEmail(email)).toHaveLength(1);

    const wrongPassword = await post('/login', {
      body: { email, password: 'contrasena-incorrecta' },
    });
    const wrongPasswordBody = await expectError(wrongPassword, 401, 'UNAUTHORIZED');
    expect(wrongPassword.headers.getSetCookie()).toEqual([]);

    const unknownEmail = await post('/login', {
      body: { email: uniqueEmail('does-not-exist'), password: 'contrasena-larga' },
    });
    const unknownEmailBody = await expectError(unknownEmail, 401, 'UNAUTHORIZED');
    expect(unknownEmail.headers.getSetCookie()).toEqual([]);

    expect(unknownEmailBody).toEqual(wrongPasswordBody);
    expect(await findSessionsForEmail(email)).toHaveLength(1);
  });
});

describe('docs/API.md §3.A y docs/BACKEND.md §5.A — POST /_api/v1/auth/logout', () => {
  it('docs/API.md §3.A: 204, limpia la cookie y revoca la sesión en DB (la cookie anterior ya no autentica)', async () => {
    const email = uniqueEmail('logout');
    const { cookie } = await registerUser(email);

    const meBefore = await get('/me', { cookie: cookie.value });
    expect(meBefore.status).toBe(200);

    const response = await post('/logout', { cookie: cookie.value });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');

    const cleared = readSetCookie(response, SESSION_COOKIE);
    expect(cleared.value).toBe('');
    expect(cleared.attributes.get('max-age')).toBe('0');

    const tokenHash = sha256Hex(cookie.value);
    expect(await countActiveSessionsForToken(tokenHash)).toBe(0);

    const meAfter = await get('/me', { cookie: cookie.value });
    await expectError(meAfter, 401, 'UNAUTHORIZED');
  });

  it('docs/API.md §3.A (D4): logout sin sesión -> 401 UNAUTHORIZED', async () => {
    const response = await post('/logout');
    await expectError(response, 401, 'UNAUTHORIZED');
  });
});

describe('docs/API.md §3.A y docs/BACKEND.md §5.A — GET /_api/v1/auth/me', () => {
  it('docs/API.md §3.A: sin cookie -> 401 UNAUTHORIZED', async () => {
    const response = await get('/me');
    await expectError(response, 401, 'UNAUTHORIZED');
  });

  it('docs/API.md §3.A: con sesión válida -> 200 con perfil sin password_hash', async () => {
    const email = uniqueEmail('me');
    const { body: registered, cookie } = await registerUser(email, {
      fullName: 'Lucía Ramos',
      phone: '+51933333333',
    });

    const response = await get('/me', { cookie: cookie.value });
    const body = await readProfile(response, 200);

    expect(body.data.id).toBe(registered.data.id);
    expect(body.data.fullName).toBe('Lucía Ramos');
    expect(body.data.role).toBe('PLAYER');

    const user = await findUserByEmail(email);
    if (user === undefined) throw new Error('El usuario de me no está en Postgres');
    expect(JSON.stringify(body)).not.toContain(user.password_hash);
    expect(body.data).not.toHaveProperty('password_hash');
  });

  it('docs/API.md §3.A y docs/BACKEND.md §5.A: sesión expirada en DB (expires_at <= NOW()) -> 401 UNAUTHORIZED', async () => {
    const email = uniqueEmail('expired');
    const { cookie } = await registerUser(email);
    const tokenHash = sha256Hex(cookie.value);

    await client.query('UPDATE sessions SET expires_at = NOW() WHERE token_hash = $1', [tokenHash]);
    expect(await countActiveSessionsForToken(tokenHash)).toBe(0);

    const response = await get('/me', { cookie: cookie.value });
    await expectError(response, 401, 'UNAUTHORIZED');
  });
});

describe('docs/API.md §1 y docs/BACKEND.md §3 (D5) — middleware same-origin en mutaciones', () => {
  it('docs/BACKEND.md §3: POST con Origin igual al origen del request atraviesa el middleware', async () => {
    const response = await post('/login', {
      body: { email: uniqueEmail('same-origin-ok'), password: 'contrasena-larga' },
      origin: APP_ORIGIN,
    });

    await expectError(response, 401, 'UNAUTHORIZED');
  });

  it('docs/API.md §1 y docs/BACKEND.md §3: POST con Origin cruzado -> 403 FORBIDDEN sin ejecutar el handler', async () => {
    const email = uniqueEmail('cross-origin');
    const response = await post('/register', {
      body: registerPayload(email),
      origin: 'https://evil.example',
    });

    await expectError(response, 403, 'FORBIDDEN');
    expect(await countTestUsers()).toBe(0);
  });

  it('docs/BACKEND.md §3 (D5): POST sin Origin o con Origin: null -> 403 FORBIDDEN sin ejecutar el handler', async () => {
    const email = uniqueEmail('missing-origin');

    const withoutOrigin = await post('/register', {
      body: registerPayload(email),
      origin: null,
    });
    await expectError(withoutOrigin, 403, 'FORBIDDEN');

    const nullOrigin = await post('/register', {
      body: registerPayload(email),
      origin: 'null',
    });
    await expectError(nullOrigin, 403, 'FORBIDDEN');

    expect(await countTestUsers()).toBe(0);
  });

  it('docs/BACKEND.md §3 (D5): un método seguro (GET) no es bloqueado por same-origin', async () => {
    const response = await get('/me', { origin: 'https://evil.example' });
    await expectError(response, 401, 'UNAUTHORIZED');
  });
});
