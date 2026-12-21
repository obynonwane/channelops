import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { poolOptions } from './pool-options.js';
import * as schema from './schema.js';

export function createDb(connectionString: string, poolMax?: number) {
  // Tests run in parallel workers against the shared pooler, so each pool is capped at 3 connections.
  const client = postgres(connectionString, poolOptions(process.env, process.env['VITEST'] === 'true' ? 3 : poolMax));
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;

/** What a transaction callback receives: the same queries as `Db`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;
