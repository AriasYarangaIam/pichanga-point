/**
 * Sprint 2 — Slice `auth` (SPRINTS.md §4 S2, fase RED).
 *
 * Contrato cubierto, citado por test:
 *  - `ARCHITECTURE.md` §4.3 y `docs/BACKEND.md` §2: hashing de contraseñas con
 *    `scrypt` nativo de `node:crypto`, sin dependencias nativas pesadas.
 *  - `SPRINTS.md` §4 S2: hash + verificación correcta pasa; contraseña incorrecta
 *    falla; dos hashes del mismo password producen salidas distintas (sal única).
 *
 * Sin base de datos ni HTTP: solo el contrato de `src/server/lib/password.ts`.
 */
import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from '../../src/server/lib/password.ts';

const PASSWORD = 'contrasena-larga';

describe('SPRINTS.md §4 S2 y docs/BACKEND.md §2 — scrypt (password.ts)', () => {
  it('SPRINTS.md §4 S2: hash + verificación correcta pasa', async () => {
    const hash = await hashPassword(PASSWORD);

    expect(typeof hash).toBe('string');
    expect(hash.length).toBeGreaterThan(0);
    expect(hash).not.toBe(PASSWORD);
    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
  });

  it('SPRINTS.md §4 S2: contraseña incorrecta falla', async () => {
    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword('contrasena-incorrecta', hash)).resolves.toBe(false);
  });

  it('SPRINTS.md §4 S2: dos hashes del mismo password difieren (sal única)', async () => {
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);

    expect(first).not.toBe(second);
    await expect(verifyPassword(PASSWORD, first)).resolves.toBe(true);
    await expect(verifyPassword(PASSWORD, second)).resolves.toBe(true);
  });
});
