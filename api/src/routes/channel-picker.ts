import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { callerOf, canSeeSpace } from '../lib/space-access.js';
import {
  channelSummary,
  onePerAudience,
  pickPage,
  PICK_MAX_PAGE_SIZE,
  PICK_PAGE_SIZE,
  recentlyUsed,
} from '../services/channel-picker.js';
import type { HonoEnv } from '../hono-types.js';

export const channelPickerRoute = new Hono<HonoEnv>();

channelPickerRoute.use(orgContext);

const spaceQuery = z.object({ spaceId: z.string(), env: z.enum(['live', 'test']).default('live') });
const pickQuery = spaceQuery.extend({
  q: z.string().max(100).optional(),
  audienceId: z.string().uuid().optional(),
  platform: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(PICK_MAX_PAGE_SIZE).default(PICK_PAGE_SIZE),
  cursor: z.string().max(4000).optional(),
});

const notFound = { error: 'Space not found' };

async function visible(c: Parameters<typeof callerOf>[0], spaceId: string): Promise<boolean> {
  return z.string().uuid().safeParse(spaceId).success && (await canSeeSpace(getDb(), callerOf(c), spaceId));
}

channelPickerRoute.get('/pick', zValidator('query', pickQuery), async (c) => {
  const { spaceId, env, limit, cursor, ...filter } = c.req.valid('query');
  if (!(await visible(c, spaceId))) return c.json(notFound, 404);
  const page = await pickPage(getDb(), c.get('orgId'), spaceId, { ...filter, env }, { limit, cursor });
  if (page === 'bad_cursor') return c.json({ error: 'That page is no longer available. Search again.' }, 400);
  return c.json(page);
});

channelPickerRoute.get('/summary', zValidator('query', spaceQuery), async (c) => {
  const { spaceId, env } = c.req.valid('query');
  if (!(await visible(c, spaceId))) return c.json(notFound, 404);
  return c.json(await channelSummary(getDb(), c.get('orgId'), spaceId, env));
});

channelPickerRoute.get('/recent', zValidator('query', spaceQuery), async (c) => {
  const { spaceId, env } = c.req.valid('query');
  if (!(await visible(c, spaceId))) return c.json(notFound, 404);
  return c.json({ channels: await recentlyUsed(getDb(), c.get('orgId'), spaceId, env) });
});

channelPickerRoute.get('/one-per-audience', zValidator('query', spaceQuery), async (c) => {
  const { spaceId, env } = c.req.valid('query');
  if (!(await visible(c, spaceId))) return c.json(notFound, 404);
  return c.json({ channels: await onePerAudience(getDb(), c.get('orgId'), spaceId, env) });
});
