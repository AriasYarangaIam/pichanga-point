import { spawnSync } from 'node:child_process';

import { resolveDatabaseUrl } from '../src/server/db/migrate.ts';

/**
 * `pnpm run db:codegen` — regenera `src/server/db/types.generated.ts` desde
 * PostgreSQL (ARCHITECTURE.md D6). La URL sale de `resolveDatabaseUrl()` para
 * no duplicar el valor por defecto en package.json.
 */
const result = spawnSync(
  'kysely-codegen',
  ['--dialect', 'postgres', '--out-file', 'src/server/db/types.generated.ts'],
  {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, DATABASE_URL: resolveDatabaseUrl() },
  },
);

process.exit(result.status ?? 1);
