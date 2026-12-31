/**
 * Hash y verificación de contraseñas con `scrypt` nativo (`docs/BACKEND.md` §2 y §3).
 *
 * Sprint 2, fase RED: la suite fija la superficie (`hashPassword`, `verifyPassword`)
 * y falla con `Not implemented` hasta la fase GREEN.
 */
export async function hashPassword(_password: string): Promise<string> {
  throw new Error('Not implemented');
}

export async function verifyPassword(_password: string, _storedHash: string): Promise<boolean> {
  throw new Error('Not implemented');
}
