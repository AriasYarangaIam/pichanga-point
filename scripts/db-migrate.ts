import { Client } from 'pg';

import { applyMigrations, listMigrationFiles, resolveDatabaseUrl } from '../src/server/db/migrate.ts';

const client = new Client({ connectionString: resolveDatabaseUrl() });

await client.connect();
try {
  const files = await listMigrationFiles();
  await applyMigrations(client);
  console.log(`Migraciones aplicadas: ${files.join(', ')}`);
} finally {
  await client.end();
}
