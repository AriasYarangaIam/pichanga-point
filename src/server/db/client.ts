import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';

import { resolveDatabaseUrl } from './migrate';
import type { DB } from './types.generated';

/**
 * Instancia singleton de Kysely + `pg.Pool` (`docs/BACKEND.md` §3).
 *
 * `allowExitOnIdle` permite que los clientes ociosos no mantengan vivo el
 * proceso en tests y scripts. La conexión es perezosa: no se abre hasta la
 * primera consulta.
 */
const pool = new Pool({
  connectionString: resolveDatabaseUrl(),
  allowExitOnIdle: true,
});

export const db = new Kysely<DB>({
  dialect: new PostgresDialect({ pool }),
});
