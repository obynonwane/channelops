import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { Queue } from 'bullmq';
import { getDb } from '../database.js';
import { crmConnections } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

const crmSyncQueue = new Queue('crm-sync', {
  connection: { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' },
});

const PROVIDERS = ['hubspot', 'salesforce', 'pipedrive', 'attio'] as const;
type Provider = (typeof PROVIDERS)[number];

function getOAuthConfig(provider: Provider, orgId: string): { authUrl: string } | null {
  const appUrl = process.env['APP_URL'] ?? 'http://localhost:3000';
  const redirectUri = `${appUrl}/api/crm/${provider}/callback`;

  if (provider === 'hubspot') {
    const clientId = process.env['HUBSPOT_CLIENT_ID'];
    if (!clientId) return null;
    const url = new URL('https://app.hubspot.com/oauth/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('scope', 'crm.objects.contacts.read crm.objects.companies.read');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', orgId);
    return { authUrl: url.toString() };
  }

  if (provider === 'salesforce') {
    const clientId = process.env['SALESFORCE_CLIENT_ID'];
    if (!clientId) return null;
    const url = new URL('https://login.salesforce.com/services/oauth2/authorize');
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', orgId);
    return { authUrl: url.toString() };
  }

  if (provider === 'pipedrive') {
    const clientId = process.env['PIPEDRIVE_CLIENT_ID'];
    if (!clientId) return null;
    const url = new URL('https://oauth.pipedrive.com/oauth/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', orgId);
    return { authUrl: url.toString() };
  }

  if (provider === 'attio') {
    const clientId = process.env['ATTIO_CLIENT_ID'];
    if (!clientId) return null;
    const url = new URL('https://app.attio.com/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('state', orgId);
    return { authUrl: url.toString() };
  }

  return null;
}

export const crmRoute = new Hono<HonoEnv>();

crmRoute.use(orgContext);

// ── GET /api/crm — list connected CRMs ───────────────────────────────────────

crmRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await db.query.crmConnections.findMany({
    where: eq(crmConnections.orgId, orgId),
    columns: { id: true, provider: true, status: true, lastSyncedAt: true, createdAt: true },
  });
  return c.json({ connections });
});

// ── POST /api/crm/:provider/connect — initiate OAuth ─────────────────────────

const providerSchema = z.object({ provider: z.enum(PROVIDERS) });

crmRoute.post('/:provider/connect', async c => {
  const providerParam = c.req.param('provider');
  const result = providerSchema.safeParse({ provider: providerParam });
  if (!result.success) return c.json({ error: 'Unknown provider' }, 400);
  const { provider } = result.data;

  const orgId = c.get('orgId');
  const db = getDb();

  const config = getOAuthConfig(provider, orgId);
  if (!config) {
    return c.json({ error: `${provider} OAuth credentials not configured on this server` }, 503);
  }

  // Upsert a pending connection record
  await db
    .insert(crmConnections)
    .values({ orgId, provider, status: 'pending' })
    .onConflictDoUpdate({
      target: [crmConnections.orgId, crmConnections.provider],
      set: { status: 'pending' },
    });

  return c.json({ authUrl: config.authUrl });
});

// ── GET /api/crm/:provider/callback — OAuth callback ─────────────────────────

crmRoute.get('/:provider/callback', async c => {
  const providerParam = c.req.param('provider');
  const result = providerSchema.safeParse({ provider: providerParam });
  if (!result.success) return c.json({ error: 'Unknown provider' }, 400);
  const { provider } = result.data;

  const code = c.req.query('code');
  const orgId = c.req.query('state');
  if (!code || !orgId) return c.json({ error: 'Missing code or state' }, 400);

  const db = getDb();
  const appUrl = process.env['APP_URL'] ?? 'http://localhost:3000';
  const redirectUri = `${appUrl}/api/crm/${provider}/callback`;

  let accessToken: string | null = null;

  try {
    if (provider === 'hubspot') {
      const clientId = process.env['HUBSPOT_CLIENT_ID'] ?? '';
      const clientSecret = process.env['HUBSPOT_CLIENT_SECRET'] ?? '';
      const res = await fetch('https://api.hubapi.com/oauth/v1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code }),
      });
      const data = await res.json() as { access_token?: string };
      accessToken = data.access_token ?? null;
    } else if (provider === 'salesforce') {
      const clientId = process.env['SALESFORCE_CLIENT_ID'] ?? '';
      const clientSecret = process.env['SALESFORCE_CLIENT_SECRET'] ?? '';
      const res = await fetch('https://login.salesforce.com/services/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code }),
      });
      const data = await res.json() as { access_token?: string };
      accessToken = data.access_token ?? null;
    } else if (provider === 'pipedrive') {
      const clientId = process.env['PIPEDRIVE_CLIENT_ID'] ?? '';
      const clientSecret = process.env['PIPEDRIVE_CLIENT_SECRET'] ?? '';
      const res = await fetch('https://oauth.pipedrive.com/oauth/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'authorization_code', redirect_uri: redirectUri, code }),
      });
      const data = await res.json() as { access_token?: string };
      accessToken = data.access_token ?? null;
    } else if (provider === 'attio') {
      const clientId = process.env['ATTIO_CLIENT_ID'] ?? '';
      const clientSecret = process.env['ATTIO_CLIENT_SECRET'] ?? '';
      const res = await fetch('https://app.attio.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code }),
      });
      const data = await res.json() as { access_token?: string };
      accessToken = data.access_token ?? null;
    }
  } catch {
    await db.update(crmConnections).set({ status: 'error' }).where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
    return c.redirect(`${appUrl}/settings/crm?error=oauth_failed`);
  }

  if (!accessToken) {
    await db.update(crmConnections).set({ status: 'error' }).where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
    return c.redirect(`${appUrl}/settings/crm?error=no_token`);
  }

  await db
    .insert(crmConnections)
    .values({ orgId, provider, status: 'connected', meta: { access_token: accessToken } })
    .onConflictDoUpdate({
      target: [crmConnections.orgId, crmConnections.provider],
      set: { status: 'connected', meta: { access_token: accessToken } },
    });

  return c.redirect(`${appUrl}/settings/crm?connected=${provider}`);
});

// ── POST /api/crm/:provider/disconnect ───────────────────────────────────────

crmRoute.post('/:provider/disconnect', async c => {
  const providerParam = c.req.param('provider');
  const result = providerSchema.safeParse({ provider: providerParam });
  if (!result.success) return c.json({ error: 'Unknown provider' }, 400);
  const { provider } = result.data;

  const orgId = c.get('orgId');
  const db = getDb();

  await db.delete(crmConnections).where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
  return c.json({ ok: true });
});

// ── POST /api/crm/sync — trigger manual sync ──────────────────────────────────

crmRoute.post('/sync', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const connections = await db.query.crmConnections.findMany({
    where: and(eq(crmConnections.orgId, orgId), eq(crmConnections.status, 'connected')),
  });

  if (connections.length === 0) return c.json({ error: 'No connected CRMs' }, 400);

  await Promise.all(
    connections.map(conn =>
      crmSyncQueue.add('sync', {
        orgId,
        provider: conn.provider,
        connectionId: conn.id,
      })
    )
  );

  return c.json({ ok: true, queued: connections.map(c => c.provider) });
});
