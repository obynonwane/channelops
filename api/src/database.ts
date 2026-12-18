import { createDb, type Db } from './db/client.js';
import { requestScopedDb } from './lib/tenant-db.js';

let _db: Db | undefined;

export function getDb(): Db {
  const scoped = requestScopedDb();
  if (scoped) return scoped;
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required');
  if (!_db) _db = createDb(url);
  return _db;
}
