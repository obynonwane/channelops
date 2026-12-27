import { Hono } from 'hono';
import { createDiagnosticDb, getDb, getOwnerDb } from '../database.js';
import {
  migrationVersionsOnDisk,
  pingDatabase,
  listAppliedMigrationVersions,
  tenantRoleReady,
  listDatabaseSessions,
} from '../repositories/health.js';
import { summarizeSessions } from '../lib/db-session-summary.js';
import { tenantRlsEnabled } from '../lib/tenant-db.js';
import { announcementQueue } from '../queues.js';

export const healthRoute = new Hono();

/**
 * GET /health        liveness: the process is up and serving HTTP. No dependencies touched.
 * GET /health/ready  readiness: everything the API and the worker need is in place:
 *                    the database answers, every migration shipped in this build has been
 *                    applied, and Redis answers. Returns 503 otherwise.
 */
healthRoute.get('/', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export interface ReadinessDeps {
  /** Resolves when the database answers a trivial query. */
  checkDatabase(): Promise<void>;
  /** Versions already recorded in schema_migrations. */
  appliedMigrations(): Promise<string[]>;
  /** Versions shipped in this build. */
  expectedMigrations(): string[];
  /** Resolves when Redis answers a command. */
  checkRedis(): Promise<void>;
  /** Resolves true when the role that enforces tenant isolation is usable. Only asked while TENANT_RLS=on. */
  tenantRoleReady?(): Promise<boolean>;
  /** One line about the database sessions, logged when a check fails. */
  describeSessions?(): Promise<string>;
}

const CHECK_TIMEOUT_MS = 3000;

function withTimeout<T>(p: Promise<T>, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), CHECK_TIMEOUT_MS);
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export const defaultReadinessDeps: ReadinessDeps = {
  async checkDatabase() {
    await pingDatabase(getDb());
  },
  async appliedMigrations() {
    return listAppliedMigrationVersions(getDb());
  },
  expectedMigrations: migrationVersionsOnDisk,
  async checkRedis() {
    // A real round trip to Redis (a cheap read on the announcements queue).
    await announcementQueue.getJobCounts('waiting');
  },
  async tenantRoleReady() {
    return tenantRoleReady(getOwnerDb());
  },
  async describeSessions() {
    const poolMax = getOwnerDb().$client.options.max;
    const db = createDiagnosticDb();
    try {
      return summarizeSessions(await listDatabaseSessions(db), poolMax);
    } finally {
      await db.$client.end({ timeout: 2 });
    }
  },
};

type CheckResult = 'ok' | 'fail';

function reportedChecks(checks: Record<string, CheckResult>): Record<string, CheckResult> {
  if (tenantRlsEnabled()) return checks;
  const { tenantIsolation: _unused, ...rest } = checks;
  return rest;
}

async function checkTenantIsolation(deps: ReadinessDeps): Promise<CheckResult> {
  try {
    const ready = await withTimeout(deps.tenantRoleReady?.() ?? Promise.resolve(false), 'tenant role');
    return ready ? 'ok' : 'fail';
  } catch (err) {
    console.error('[ready] tenant role check failed:', err instanceof Error ? err.message : err);
    return 'fail';
  }
}

async function logDatabaseSessions(deps: ReadinessDeps, ready: boolean): Promise<void> {
  if (ready || !deps.describeSessions) return;
  try {
    console.error(`[ready] ${await withTimeout(deps.describeSessions(), 'sessions')}`);
  } catch {
    console.error('[ready] could not read database sessions');
  }
}

export function createReadinessRoute(deps: ReadinessDeps = defaultReadinessDeps): Hono {
  const route = new Hono();

  route.get('/', async (c) => {
    const checks: Record<'database' | 'migrations' | 'redis' | 'tenantIsolation', CheckResult> = {
      database: 'fail',
      migrations: 'fail',
      redis: 'fail',
      tenantIsolation: 'ok',
    };
    let pending: string[] = [];

    try {
      await withTimeout(deps.checkDatabase(), 'database');
      checks.database = 'ok';
      const applied = new Set(await withTimeout(deps.appliedMigrations(), 'migrations'));
      pending = deps.expectedMigrations().filter((v) => !applied.has(v));
      if (pending.length === 0) checks.migrations = 'ok';
    } catch (err) {
      // Log the reason server-side; the response never includes connection details.
      console.error('[ready] database check failed:', err instanceof Error ? err.message : err);
    }

    try {
      await withTimeout(deps.checkRedis(), 'redis');
      checks.redis = 'ok';
    } catch (err) {
      console.error('[ready] redis check failed:', err instanceof Error ? err.message : err);
    }

    if (tenantRlsEnabled()) checks.tenantIsolation = await checkTenantIsolation(deps);

    const ready = Object.values(checks).every((v) => v === 'ok');
    await logDatabaseSessions(deps, ready);
    return c.json(
      {
        status: ready ? 'ready' : 'not_ready',
        checks: reportedChecks(checks),
        ...(pending.length > 0 && { pendingMigrations: pending.length }),
        timestamp: new Date().toISOString(),
      },
      ready ? 200 : 503,
    );
  });

  return route;
}

healthRoute.route('/ready', createReadinessRoute());
