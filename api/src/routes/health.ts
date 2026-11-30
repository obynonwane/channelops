import { Hono } from 'hono';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { migrationVersionsOnDisk } from '../db/migrate.js';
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
    await getDb().execute(sql`select 1`);
  },
  async appliedMigrations() {
    const rows = await getDb().execute<{ version: string }>(sql`select version from schema_migrations`);
    return Array.from(rows).map((r) => r.version);
  },
  expectedMigrations: migrationVersionsOnDisk,
  async checkRedis() {
    // A real round trip to Redis (a cheap read on the announcements queue).
    await announcementQueue.getJobCounts('waiting');
  },
};

type CheckResult = 'ok' | 'fail';

export function createReadinessRoute(deps: ReadinessDeps = defaultReadinessDeps): Hono {
  const route = new Hono();

  route.get('/', async (c) => {
    const checks: Record<'database' | 'migrations' | 'redis', CheckResult> = {
      database: 'fail',
      migrations: 'fail',
      redis: 'fail',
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

    const ready = Object.values(checks).every((v) => v === 'ok');
    return c.json(
      {
        status: ready ? 'ready' : 'not_ready',
        checks,
        ...(pending.length > 0 && { pendingMigrations: pending.length }),
        timestamp: new Date().toISOString(),
      },
      ready ? 200 : 503,
    );
  });

  return route;
}

healthRoute.route('/ready', createReadinessRoute());
