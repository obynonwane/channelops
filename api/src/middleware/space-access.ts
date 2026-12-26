import { getDb } from '../database.js';
import {
  canDraftInAnySpace,
  canManageSpace,
  canOperateSpace,
  canSendInAnySpace,
  isOrgAdmin,
  isOrgOwner,
} from '../lib/space-access.js';
import type { MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../hono-types.js';

// Use after `orgContext`, which records the caller's organisation role. Rules: SAAS_PRD.md sections 16.3 and 21.1.

/** Org Owners and Org Admins only. */
export const requireOrgAdmin =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    if (!isOrgAdmin(c.get('orgRole'))) return c.json({ error: message }, 403);
    await next();
  };

/** Anyone who may send in at least one Space (Space Admins and Operators), Org Admins and the Org Owner. */
export const requireSender =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    if (!(await canSendInAnySpace(getDb(), c.get('userId'), c.get('orgRole')))) return c.json({ error: message }, 403);
    await next();
  };

/** Anyone who may draft in at least one Space (Drafters and above), Org Admins and the Org Owner. */
export const requireDrafter =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    if (!(await canDraftInAnySpace(getDb(), c.get('userId'), c.get('orgRole')))) return c.json({ error: message }, 403);
    await next();
  };

/** The Org Owner only. */
export const requireOrgOwner =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    if (!isOrgOwner(c.get('orgRole'))) return c.json({ error: message }, 403);
    await next();
  };

/** A Space Admin of the Space in the `:id` path parameter, an Org Admin or the Org Owner. */
export const requireSpaceManager =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    const allowed = await canManageSpace(getDb(), c.get('userId'), c.get('orgRole'), c.req.param('id') ?? '');
    if (!allowed) return c.json({ error: message }, 403);
    await next();
  };

/** A Space Operator or Space Admin of the Space in the `:id` path parameter, an Org Admin or the Org Owner. */
export const requireSpaceRunner =
  (message: string): MiddlewareHandler<HonoEnv> =>
  async (c, next) => {
    const allowed = await canOperateSpace(getDb(), c.get('userId'), c.get('orgRole'), c.req.param('id') ?? '');
    if (!allowed) return c.json({ error: message }, 403);
    await next();
  };

/** Changing a Space's status (archive, unarchive) is for Org Admins; any other change is for its managers. */
export const requireSpaceUpdateAccess: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const body = (await c.req.json().catch(() => ({}))) as { status?: unknown };
  if (body.status !== undefined) {
    return requireOrgAdmin('Only Org Owners and Org Admins can archive or unarchive a Space')(c, next);
  }
  return requireSpaceManager('Only a Space Admin of this Space, an Org Admin or the Org Owner can change it')(c, next);
};

/** Branding is for Org Admins; the custom (white-label) domain inside it is for the Org Owner. */
export const requireBrandingEditAccess: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const body = (await c.req.json().catch(() => ({}))) as { customDomain?: unknown };
  if (!isOrgAdmin(c.get('orgRole')))
    return c.json({ error: 'Only Org Owners and Org Admins can change branding' }, 403);
  if (body.customDomain !== undefined && !isOrgOwner(c.get('orgRole'))) {
    return c.json({ error: 'Only the Org Owner can set the custom domain' }, 403);
  }
  await next();
};

/** Connecting or disconnecting a platform is org-level: Org Owners and Org Admins only (SAAS_PRD.md section 16.3). */
export const requireConnectorAdmin = requireOrgAdmin(
  'Only Org Owners and Org Admins can connect or disconnect a platform',
);
