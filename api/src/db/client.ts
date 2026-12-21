import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { poolOptions } from './pool-options.js';
import * as schema from './schema.js';

export function createDb(connectionString: string, poolMax?: number) {
  // In VITEST, test files run in parallel (up to ~10 workers on this machine).
  // Supabase's PgBouncer has a limited server connection pool. We cap each
  // worker pool at max:3 to stay well under the pooler limit (~10 workers × 3
  // = 30 connections), set idle_timeout so postgres.js proactively closes idle
  // connections before PgBouncer times them out server-side (avoids reconnect
  // loops), and connect_timeout to bound any connection acquisition stalls.
  const isTest = process.env['VITEST'] === 'true';
  const client = isTest
    ? postgres(connectionString, {
        max: 3,
        idle_timeout: 20,
        connect_timeout: 15,
        // PgBouncer in transaction-pooling mode is incompatible with server-side
        // prepared statements (it routes exec to a different server than prepare).
        // Disabling prepare forces simple/extended query without named statements.
        prepare: false,
      })
    : // Supabase's transaction pooler (port 6543, used by the cloud deploy) does not work with named prepared
      // statements: under concurrent queries the connections stall. Plain extended queries work on every
      // connection type (direct, session pooler, transaction pooler).
      postgres(connectionString, poolOptions(process.env, poolMax));
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;

/** What a transaction callback receives: the same queries as `Db`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;
