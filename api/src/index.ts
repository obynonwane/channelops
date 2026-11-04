import { serve } from '@hono/node-server';
import { runMigrations } from './db/index.js';
import { app, setRateLimits } from './app.js';
import { getSystemSetting } from './db/lib/system-settings.js';

async function start(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  if (!process.env['BETTER_AUTH_SECRET']) {
    throw new Error('BETTER_AUTH_SECRET is required — all user sessions will be invalid without it');
  }
  if (process.env['BETTER_AUTH_SECRET'] === 'change-me-to-a-32-char-random-string') {
    console.warn('[WARN] BETTER_AUTH_SECRET is using the default placeholder value — change it before deploying');
  }
  if (!process.env['REDIS_URL']) {
    console.warn('[WARN] REDIS_URL not set — BullMQ will attempt to connect to redis://localhost:6379');
  }

  console.log('running migrations...');
  await runMigrations(databaseUrl, 'up');

  const [globalRpmStr, authRpmStr] = await Promise.all([
    getSystemSetting('rate_limit_global_rpm'),
    getSystemSetting('rate_limit_auth_rpm'),
  ]);
  setRateLimits(parseInt(globalRpmStr) || 120, parseInt(authRpmStr) || 10);

  const port = Number(process.env['PORT'] ?? 3001);
  serve({ fetch: app.fetch, port }, () => {
    console.log(`api listening on port ${port}`);
  });
}

if (process.env['NODE_ENV'] !== 'test') {
  start().catch(err => {
    console.error('failed to start:', err);
    process.exit(1);
  });
}
