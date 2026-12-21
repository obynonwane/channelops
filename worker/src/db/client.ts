import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { poolOptions } from './pool-options.js';
import * as schema from './schema.js';

const pools = new Map<string, Db>();

/** One pool per connection string: the processors call this on every job, and a pool per job exhausts the database's connections. */
export function createDb(connectionString: string): Db {
  const existing = pools.get(connectionString);
  if (existing) return existing;
  const db = drizzle(postgres(connectionString, poolOptions(process.env)), { schema });
  pools.set(connectionString, db);
  return db;
}

export type Db = ReturnType<typeof drizzle<typeof schema>>;
