import { createDb, type Db } from './db/client.js';
import { requestScopedDb } from './lib/tenant-db.js';

let _db: Db | undefined;

export function getDb(): Db {
  const scoped = requestScopedDb();
  if (scoped) return scoped;
  return getOwnerDb();
}

/** The connection that is not limited to one organisation, for the few steps that must look across organisations. */
export function getOwnerDb(): Db {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required');
  if (!_db) _db = createDb(url);
  return _db;
}

let _tenantDb: Db | undefined;

/**
 * A second pool just for the per-request transactions. A request holds its connection for its whole life, so on the
 * shared pool a burst of requests that each need another connection (detached work, owner-only steps) would wait on each other.
 */
export function getTenantPoolDb(): Db {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required');
  if (!_tenantDb) _tenantDb = createDb(url, Number(process.env['TENANT_POOL_MAX']) || undefined);
  return _tenantDb;
}

/** A fresh single-connection client for diagnostics, so a stuck main pool cannot block the look. */
export function createDiagnosticDb(): Db {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required');
  return createDb(url, 1);
}
