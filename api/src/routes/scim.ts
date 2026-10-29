/**
 * SCIM 2.0 — /scim/v2/Users
 *
 * Authenticated via Bearer token (org-specific SCIM token from scim_tokens table).
 * Used by IdPs (Okta, Azure AD, etc.) to provision and deprovision users automatically.
 *
 * Supported operations:
 *   GET    /scim/v2/Users          list users
 *   POST   /scim/v2/Users          create user (triggers invite or immediate provision)
 *   GET    /scim/v2/Users/:id      get user
 *   PATCH  /scim/v2/Users/:id      update (activate / deactivate)
 *   DELETE /scim/v2/Users/:id      deactivate user
 */

import { Hono } from 'hono';
import { createHash } from 'crypto';
import { eq, and, isNull, ilike } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users, orgs, scimTokens } from '../db/index.js';
import { checkSeatLimit } from '../middleware/plan-limits.js';

export const scimRoute = new Hono();

// ─── SCIM auth middleware ─────────────────────────────────────────────────────

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

scimRoute.use('*', async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json(scimError(401, 'Bearer token required'), 401);
  }

  const rawToken = authHeader.slice(7);
  const tokenHash = hashToken(rawToken);
  const db = getDb();

  const tokenRow = await db.query.scimTokens.findFirst({
    where: eq(scimTokens.tokenHash, tokenHash),
  });

  if (!tokenRow) return c.json(scimError(401, 'Invalid token'), 401);

  // Update last used
  await db
    .update(scimTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(scimTokens.id, tokenRow.id));

  c.set('scimOrgId' as never, tokenRow.orgId);
  await next();
});

// ─── SCIM helpers ────────────────────────────────────────────────────────────

const SCIM_SCHEMA = 'urn:ietf:params:scim:schemas:core:2.0:User';
const SCIM_LIST_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse';

function scimError(status: number, detail: string) {
  return {
    schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
    status: String(status),
    detail,
  };
}

function toScimUser(user: typeof users.$inferSelect) {
  return {
    schemas: [SCIM_SCHEMA],
    id: user.id,
    externalId: user.id,
    userName: user.email,
    name: { formatted: user.name },
    emails: [{ value: user.email, primary: true }],
    active: !user.deactivatedAt,
    meta: {
      resourceType: 'User',
      created: user.createdAt.toISOString(),
      lastModified: user.createdAt.toISOString(),
      location: `/scim/v2/Users/${user.id}`,
    },
  };
}

// ─── GET /scim/v2/Users ───────────────────────────────────────────────────────

scimRoute.get('/', async c => {
  const orgId = c.get('scimOrgId' as never) as string;
  const db = getDb();

  const startIndex = parseInt(c.req.query('startIndex') ?? '1', 10);
  const count = parseInt(c.req.query('count') ?? '100', 10);
  const filter = c.req.query('filter') ?? '';

  let where = eq(users.orgId, orgId);

  // Basic filter: userName eq "email@example.com"
  const emailMatch = filter.match(/userName\s+eq\s+"([^"]+)"/i);
  if (emailMatch?.[1]) {
    const email = emailMatch[1];
    where = and(eq(users.orgId, orgId), ilike(users.email, email)) as typeof where;
  }

  const allUsers = await db.query.users.findMany({ where });
  const page = allUsers.slice(startIndex - 1, startIndex - 1 + count);

  return c.json({
    schemas: [SCIM_LIST_SCHEMA],
    totalResults: allUsers.length,
    startIndex,
    itemsPerPage: page.length,
    Resources: page.map(toScimUser),
  });
});

// ─── POST /scim/v2/Users — provision a new user ───────────────────────────────

scimRoute.post('/', async c => {
  const orgId = c.get('scimOrgId' as never) as string;
  const body = await c.req.json<{
    userName?: string;
    name?: { formatted?: string; givenName?: string; familyName?: string };
    emails?: Array<{ value: string; primary?: boolean }>;
    active?: boolean;
  }>();

  const email = body.userName ?? body.emails?.find(e => e.primary)?.value ?? body.emails?.[0]?.value;
  if (!email) return c.json(scimError(400, 'userName or emails[].value is required'), 400);

  const name =
    body.name?.formatted ??
    [body.name?.givenName, body.name?.familyName].filter(Boolean).join(' ') ??
    email.split('@')[0] ??
    'User';

  const db = getDb();

  // Check if user already exists in this org
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    if (existing.orgId !== orgId) {
      return c.json(scimError(409, 'User belongs to another organisation'), 409);
    }
    // Re-activate if deactivated
    if (existing.deactivatedAt) {
      await db.update(users).set({ deactivatedAt: null }).where(eq(users.id, existing.id));
    }
    return c.json(toScimUser({ ...existing, deactivatedAt: null }), 200);
  }

  // Get the org's default space for automatic membership
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json(scimError(404, 'Organisation not found'), 404);

  // Enforce seat limits before creating a new user
  try {
    await checkSeatLimit(db, orgId);
  } catch (err) {
    return c.json(scimError(403, String(err)), 403);
  }

  // Create a placeholder user record. They'll complete sign-in via SSO.
  // We insert into users with no password (SSO-only) — BA account created on first SSO login.
  let newUser: typeof users.$inferSelect | undefined;
  try {
    const [row] = await db
      .insert(users)
      .values({
        email,
        name,
        orgId,
        orgRole: null,
      })
      .returning();
    newUser = row;
  } catch (err) {
    console.error('[scim] failed to insert user:', err);
    return c.json(scimError(500, 'Failed to create user'), 500);
  }

  if (!newUser) return c.json(scimError(500, 'Failed to create user'), 500);

  return c.json(toScimUser(newUser), 201);
});

// ─── GET /scim/v2/Users/:id ───────────────────────────────────────────────────

scimRoute.get('/:id', async c => {
  const orgId = c.get('scimOrgId' as never) as string;
  const id = c.req.param('id');
  const db = getDb();

  const user = await db.query.users.findFirst({
    where: and(eq(users.id, id), eq(users.orgId, orgId)),
  });

  if (!user) return c.json(scimError(404, 'User not found'), 404);
  return c.json(toScimUser(user));
});

// ─── PATCH /scim/v2/Users/:id — activate / deactivate / rename ───────────────

scimRoute.patch('/:id', async c => {
  const orgId = c.get('scimOrgId' as never) as string;
  const id = c.req.param('id');
  const db = getDb();

  const user = await db.query.users.findFirst({
    where: and(eq(users.id, id), eq(users.orgId, orgId)),
  });
  if (!user) return c.json(scimError(404, 'User not found'), 404);

  const body = await c.req.json<{
    Operations?: Array<{
      op: string;
      path?: string;
      value?: unknown;
    }>;
  }>();

  const updates: Partial<typeof users.$inferInsert> = {};

  for (const op of body.Operations ?? []) {
    const operation = op.op.toLowerCase();

    if (op.path === 'active' || (typeof op.value === 'object' && op.value !== null && 'active' in (op.value as object))) {
      const active =
        op.path === 'active'
          ? Boolean(op.value)
          : Boolean((op.value as Record<string, unknown>)['active']);

      updates.deactivatedAt = active ? null : new Date();
    }

    if (op.path === 'name.formatted' && operation === 'replace') {
      updates.name = String(op.value);
    }
  }

  if (Object.keys(updates).length > 0) {
    await db.update(users).set(updates).where(eq(users.id, id));
  }

  const updated = await db.query.users.findFirst({
    where: eq(users.id, id),
  });

  return c.json(toScimUser(updated!));
});

// ─── DELETE /scim/v2/Users/:id — deactivate (soft delete) ────────────────────

scimRoute.delete('/:id', async c => {
  const orgId = c.get('scimOrgId' as never) as string;
  const id = c.req.param('id');
  const db = getDb();

  const user = await db.query.users.findFirst({
    where: and(eq(users.id, id), eq(users.orgId, orgId)),
  });
  if (!user) return c.json(scimError(404, 'User not found'), 404);

  await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, id));
  return new Response(null, { status: 204 });
});
