import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Client } from 'pg';

/**
 * Migraciones SQL de Pichanga Point.
 *
 * El esquema SQL es la única fuente de verdad (ARCHITECTURE.md D6). Los archivos
 * viven en `src/server/db/migrations/*.sql` en orden lexicográfico y son
 * idempotentes por contrato (SPRINTS.md §4 S0), por lo que aplicarlos dos veces
 * no produce error.
 */

const DEFAULT_DATABASE_URL = 'postgres://pichanga:pichanga@127.0.0.1:5435/pichanga_test';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  return url && url.trim().length > 0 ? url : DEFAULT_DATABASE_URL;
}

export async function listMigrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS_DIR);
  return entries.filter((entry) => entry.endsWith('.sql')).sort();
}

export async function applyMigrations(client: Client): Promise<void> {
  for (const file of await listMigrationFiles()) {
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
}
