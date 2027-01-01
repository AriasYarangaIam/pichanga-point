/**
 * Sesiones stateful con cookie `pp_session` (`docs/BACKEND.md` §5.A y `docs/DATABASE.md` §3).
 *
 * - Token aleatorio de 32 bytes; en `sessions` solo se guarda su hash SHA-256.
 * - `expires_at = NOW() + 30 días` alineado con `Max-Age=2592000` (D3).
 * - Cookie con `HttpOnly`, `Secure` siempre presente (D2), `SameSite=Lax`, `Path=/`.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import { sql } from 'kysely';

import { db } from '../db/client';
import type { UserRole } from '../db/types.generated';

export const SESSION_COOKIE = 'pp_session';
export const SESSION_TTL_SECONDS = 2_592_000; // 30 días (docs/BACKEND.md §5.A)

const TOKEN_BYTES = 32;

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
}

export interface SessionMetadata {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Token aleatorio de 32 bytes en hexadecimal (64 caracteres). */
export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex');
}

/** Hash SHA-256 en hexadecimal: es lo único que se persiste en `sessions`. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Serializa la cookie `pp_session` con los 4 flags y `Max-Age=2592000`. */
export function setSessionCookie(c: Context, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** Limpia la cookie `pp_session` (`Max-Age=0`). */
export function clearSessionCookie(c: Context): void {
  setCookie(c, SESSION_COOKIE, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
  });
}

/** Inserta una sesión nueva y devuelve el token plano que viaja en la cookie. */
export async function createSession(
  userId: string,
  metadata: SessionMetadata = {},
): Promise<{ token: string }> {
  const token = generateSessionToken();
  await db
    .insertInto('sessions')
    .values({
      user_id: userId,
      token_hash: hashSessionToken(token),
      expires_at: sql<Date>`NOW() + interval '30 days'`,
      ip_address: metadata.ipAddress ?? null,
      user_agent: metadata.userAgent ?? null,
    })
    .execute();
  return { token };
}

/** Devuelve el usuario de una sesión activa (`expires_at > NOW()`) o `undefined`. */
export async function findUserBySessionToken(token: string): Promise<SessionUser | undefined> {
  const row = await db
    .selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .select(['users.id', 'users.full_name', 'users.email', 'users.phone', 'users.role'])
    .where('sessions.token_hash', '=', hashSessionToken(token))
    .where('sessions.expires_at', '>', sql<Date>`NOW()`)
    .executeTakeFirst();

  if (row === undefined) return undefined;

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
  };
}

/** Revoca la sesión asociada al token (deja de estar activa en PostgreSQL). */
export async function revokeSession(token: string): Promise<void> {
  await db
    .deleteFrom('sessions')
    .where('token_hash', '=', hashSessionToken(token))
    .execute();
}
