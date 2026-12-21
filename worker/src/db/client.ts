import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { poolOptions } from './pool-options.js';
import * as schema from './schema.js';

export function createDb(connectionString: string) {
  // prepare: false so this also works through Supabase's transaction pooler (port 6543), where named
  // prepared statements stall under concurrent queries.
  const client = postgres(connectionString, poolOptions(process.env));
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
