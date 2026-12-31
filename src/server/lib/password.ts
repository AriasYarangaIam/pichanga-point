/**
 * Hash y verificación de contraseñas con `scrypt` nativo (`docs/BACKEND.md` §2 y §5.A).
 *
 * - Sal aleatoria única por hash (D9): dos hashes del mismo password difieren.
 * - Comparación en tiempo constante con `timingSafeEqual`.
 */
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const HASH_PREFIX = 'scrypt';
const HEX_PATTERN = /^[0-9a-f]+$/i;

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

/** Devuelve `scrypt$<salHex>$<derivacionHex>` con sal aleatoria de 16 bytes. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH).toString('hex');
  const derivedKey = await deriveKey(password, salt);
  return `${HASH_PREFIX}$${salt}$${derivedKey.toString('hex')}`;
}

/** Verifica una contraseña contra el hash almacenado en tiempo constante. */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== HASH_PREFIX) return false;

  const salt = parts[1];
  const expectedHex = parts[2];
  if (salt === undefined || expectedHex === undefined) return false;
  if (!HEX_PATTERN.test(salt) || !HEX_PATTERN.test(expectedHex)) return false;
  if (expectedHex.length !== KEY_LENGTH * 2) return false;

  const expected = Buffer.from(expectedHex, 'hex');
  const derivedKey = await deriveKey(password, salt);
  return timingSafeEqual(derivedKey, expected);
}
