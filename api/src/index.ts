import { serve } from '@hono/node-server';
import { runMigrations } from './db/index.js';
import { app, setRateLimits } from './app.js';
import { getSystemSetting } from './db/lib/system-settings.js';
import { validateAiConfig } from './lib/ai-models.js';
import { registerConfiguredProviders } from './services/payments/index.js';
import { registerSharedWebhookOnStart } from './services/telegram-shared-webhook.js';
import { apiPublicUrl } from './lib/public-url.js';

async function start(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  if (!process.env['BETTER_AUTH_SECRET']) {
    throw new Error('BETTER_AUTH_SECRET is required — all user sessions will be invalid without it');
  }
  if (process.env['BETTER_AUTH_SECRET'] === 'change-me-to-a-32-char-random-string') {
    console.warn('[WARN] BETTER_AUTH_SECRET is using the default placeholder value — change it before deploying');
  }
  validateAiConfig();
  if (!process.env['REDIS_URL']) {
    console.warn('[WARN] REDIS_URL not set — BullMQ will attempt to connect to redis://localhost:6379');
  }

  // Local dev: apply pending migrations on startup (default). Cloud releases set
  // RUN_MIGRATIONS_ON_START=false and run `node dist/db/migrate.js up` as a separate step
  // that must succeed before the API starts (see deploy/README.md).
  if (process.env['RUN_MIGRATIONS_ON_START'] === 'false') {
    console.log('skipping startup migrations (RUN_MIGRATIONS_ON_START=false); /health/ready reports pending ones');
  } else {
    console.log('running migrations...');
    await runMigrations(databaseUrl, 'up');
  }

  const [globalRpmStr, authRpmStr] = await Promise.all([
    getSystemSetting('rate_limit_global_rpm'),
    getSystemSetting('rate_limit_auth_rpm'),
  ]);
  setRateLimits(parseInt(globalRpmStr) || 120, parseInt(authRpmStr) || 10);

  const port = Number(process.env['PORT'] ?? 3001);
  console.log('[payments] providers set up:', registerConfiguredProviders().join(', ') || 'none');
  const server = serve({ fetch: app.fetch, port }, () => {
    console.log(`api listening on port ${port}`);
  });
  void registerSharedWebhookOnStart(apiPublicUrl());

  // Graceful shutdown: stop accepting connections, let in-flight requests finish, then exit.
  // As PID 1 in a container, Node ignores SIGTERM unless a handler is registered.
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, closing HTTP server...`);
    const force = setTimeout(() => {
      console.error('shutdown timed out, exiting');
      process.exit(1);
    }, 25_000);
    force.unref();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.env['NODE_ENV'] !== 'test') {
  start().catch((err) => {
    console.error('failed to start:', err);
    process.exit(1);
  });
}
