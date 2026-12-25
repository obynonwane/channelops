import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { requireSender } from '../middleware/space-access.js';
import type { Context } from 'hono';
import { callerOf, canOperateSpace, canSeeSpace, resolveAddSpace, resolveSpaceScope } from '../lib/space-access.js';
import { getAudience } from '../repositories/audiences.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { audiencesPage } from '../services/small-lists.js';
import {
  NAME_TAKEN,
  audienceNameSchema,
  createAudience,
  removeAudience,
  renameAudience,
} from '../services/audiences.js';
import type { HonoEnv } from '../hono-types.js';

export const audiencesRoute = new Hono<HonoEnv>();

audiencesRoute.use(orgContext);

const nameBody = z.object({ name: audienceNameSchema, spaceId: z.string().uuid().optional() });
const listQuery = pageQuery.extend({ spaceId: z.string().uuid().optional() });
const idParam = z.object({ id: z.string().uuid() });
const SENDERS_ONLY = 'Only people who can send announcements can change audiences.';

/** An audience is changed only by someone who can send in its Space; a Space they cannot see answers "not found". */
async function refuseAudienceChange(db: ReturnType<typeof getDb>, c: Context<HonoEnv>, id: string) {
  const audience = await getAudience(db, c.get('orgId'), id);
  if (!audience) return null;
  const caller = callerOf(c);
  if (!(await canSeeSpace(db, caller, audience.spaceId))) return { error: 'Audience not found', status: 404 as const };
  if (!(await canOperateSpace(db, caller.userId, caller.orgRole, audience.spaceId)))
    return { error: SENDERS_ONLY, status: 403 as const };
  return null;
}

audiencesRoute.get('/', zValidator('query', listQuery), async (c) => {
  const query = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), query.spaceId);
  if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
  const page = await audiencesPage(db, c.get('orgId'), query, scope);
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ audiences: items, ...rest });
});

audiencesRoute.post('/', requireSender(SENDERS_ONLY), zValidator('json', nameBody), async (c) => {
  const { name, spaceId } = c.req.valid('json');
  const db = getDb();
  const space = await resolveAddSpace(db, callerOf(c), spaceId);
  if ('error' in space) return c.json({ error: space.error }, space.status);
  const created = await createAudience(db, { orgId: c.get('orgId'), spaceId: space.spaceId }, c.get('userId'), name);
  if (created === 'exists') return c.json({ error: NAME_TAKEN }, 409);
  return c.json({ audience: created }, 201);
});

audiencesRoute.patch(
  '/:id',
  requireSender(SENDERS_ONLY),
  zValidator('param', idParam),
  zValidator('json', nameBody),
  async (c) => {
    const db = getDb();
    const { id } = c.req.valid('param');
    const refused = await refuseAudienceChange(db, c, id);
    if (refused) return c.json({ error: refused.error }, refused.status);
    const result = await renameAudience(db, c.get('orgId'), id, c.req.valid('json').name);
    if (result === 'not_found') return c.json({ error: 'Audience not found' }, 404);
    if (result === 'exists') return c.json({ error: NAME_TAKEN }, 409);
    return c.json({ ok: true });
  },
);

audiencesRoute.delete('/:id', requireSender(SENDERS_ONLY), zValidator('param', idParam), async (c) => {
  const db = getDb();
  const { id } = c.req.valid('param');
  const refused = await refuseAudienceChange(db, c, id);
  if (refused) return c.json({ error: refused.error }, refused.status);
  const outcome = await removeAudience(db, c.get('orgId'), id);
  if (outcome.result === 'not_found') return c.json({ error: 'Audience not found' }, 404);
  if (outcome.result === 'in_use') {
    return c.json(
      { error: 'Move these channels to another audience first, then delete this one.', channels: outcome.channels },
      409,
    );
  }
  return c.json({ ok: true });
});
