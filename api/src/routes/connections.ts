import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { requireConnectorAdmin, requireSender, requireSpaceManager } from '../middleware/space-access.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { connectionsPage, setNameLine } from '../services/connections.js';
import { checkPresence } from '../services/bot-presence.js';
import { deleteConnection, deletePreview, SHARED_CANNOT_BE_DELETED } from '../services/connection-delete.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import { getSpace } from '../repositories/spaces.js';
import { deleteConnectionBranding, saveConnectionBranding } from '../repositories/connection-brandings.js';
import { audiencesOfConnection, setConnectionAudiences } from '../repositories/connection-audiences.js';
import { storeLookPicture } from '../services/look-picture.js';
import { LOGO_MAX_BYTES } from '../services/org-logo.js';
import { PLATFORMS } from '../types/index.js';
import type { HonoEnv } from '../hono-types.js';

export const connectionsRoute = new Hono<HonoEnv>();

connectionsRoute.use(orgContext);

const NOT_FOUND = 'We could not find that bot or app.';
const connectionParam = z.object({ connectionId: z.string().uuid() });
const spaceParam = z.object({ connectionId: z.string().uuid(), id: z.string().uuid() });

const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const lookBody = z.object({
  displayName: z.preprocess(blankToNull, z.string().trim().max(64).nullable()).optional(),
  description: z.preprocess(blankToNull, z.string().trim().max(120).nullable()).optional(),
  logoUrl: z
    .preprocess(
      blankToNull,
      z
        .string()
        .trim()
        .max(2000)
        .url()
        .refine((v) => v.startsWith('https://'), 'The logo address must start with https://')
        .nullable(),
    )
    .optional(),
});

const pictureLimit = bodyLimit({
  maxSize: LOGO_MAX_BYTES + 64 * 1024,
  onError: (c) => c.json({ error: 'That picture is larger than 1 MB. Use a smaller one.' }, 400),
});

async function savePicture(c: Context<HonoEnv>) {
  let file: unknown = null;
  try {
    file = (await c.req.formData()).get('file');
  } catch {
    file = null;
  }
  if (!(file instanceof File)) return c.json({ error: 'Choose a picture to upload.' }, 400);
  const result = await storeLookPicture(c.get('orgId'), {
    type: file.type,
    size: file.size,
    bytes: Buffer.from(await file.arrayBuffer()),
  });
  if (!result.ok) return c.json({ error: result.error }, result.status);
  return c.json({ logoUrl: result.logoUrl }, 201);
}

const spaceOf = async (orgId: string, id: string) => getSpace(getDb(), id, orgId);
const ownedConnection = async (orgId: string, id: string) => getPlatformConnection(getDb(), id, orgId);

connectionsRoute.get(
  '/',
  zValidator('query', pageQuery.extend({ platform: z.enum(PLATFORMS).optional() })),
  async (c) => {
    const { platform, ...page } = c.req.valid('query');
    const result = await connectionsPage(getDb(), c.get('orgId'), platform, page);
    if (result === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const { items, ...rest } = result;
    return c.json({ connections: items, ...rest });
  },
);

connectionsRoute.put(
  '/:connectionId/branding',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  zValidator('json', lookBody),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    await saveConnectionBranding(getDb(), orgId, connectionId, null, c.req.valid('json'));
    return c.json({ ok: true });
  },
);

connectionsRoute.post(
  '/:connectionId/branding/picture',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  pictureLimit,
  async (c) => {
    const { connectionId } = c.req.valid('param');
    if (!(await ownedConnection(c.get('orgId'), connectionId))) return c.json({ error: NOT_FOUND }, 404);
    return savePicture(c);
  },
);

connectionsRoute.put(
  '/:connectionId/name-line',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  zValidator('json', z.object({ show: z.boolean() })),
  async (c) => {
    const { connectionId } = c.req.valid('param');
    const result = await setNameLine(getDb(), c.get('orgId'), connectionId, c.req.valid('json').show);
    return result.ok ? c.json({ ok: true }) : c.json({ error: result.error }, result.status);
  },
);

connectionsRoute.delete(
  '/:connectionId/branding',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    await deleteConnectionBranding(getDb(), orgId, connectionId, null);
    return c.json({ ok: true });
  },
);

const SPACE_ADMINS_ONLY = 'Only a Space Admin of this Space, an Org Admin or the Org Owner can change its look.';

connectionsRoute.put(
  '/:connectionId/branding/spaces/:id',
  requireSpaceManager(SPACE_ADMINS_ONLY),
  zValidator('param', spaceParam),
  zValidator('json', lookBody),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId, id } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    if (!(await spaceOf(orgId, id))) return c.json({ error: 'We could not find that Space.' }, 404);
    await saveConnectionBranding(getDb(), orgId, connectionId, id, c.req.valid('json'));
    return c.json({ ok: true });
  },
);

connectionsRoute.post(
  '/:connectionId/branding/spaces/:id/picture',
  requireSpaceManager(SPACE_ADMINS_ONLY),
  zValidator('param', spaceParam),
  pictureLimit,
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId, id } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    if (!(await spaceOf(orgId, id))) return c.json({ error: 'We could not find that Space.' }, 404);
    return savePicture(c);
  },
);

connectionsRoute.delete(
  '/:connectionId/branding/spaces/:id',
  requireSpaceManager(SPACE_ADMINS_ONLY),
  zValidator('param', spaceParam),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId, id } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    if (!(await spaceOf(orgId, id))) return c.json({ error: 'We could not find that Space.' }, 404);
    await deleteConnectionBranding(getDb(), orgId, connectionId, id);
    return c.json({ ok: true });
  },
);

connectionsRoute.get('/:connectionId/audiences', zValidator('param', connectionParam), async (c) => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.valid('param');
  if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
  const asked = z.string().uuid().safeParse(c.req.query('spaceId'));
  const spaceId = asked.success ? asked.data : undefined;
  return c.json({ audiences: await audiencesOfConnection(getDb(), orgId, connectionId, spaceId) });
});

connectionsRoute.put(
  '/:connectionId/audiences',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  zValidator(
    'json',
    z.object({ audienceIds: z.array(z.string().uuid()).max(200), spaceId: z.string().uuid().optional() }),
  ),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId } = c.req.valid('param');
    if (!(await ownedConnection(orgId, connectionId))) return c.json({ error: NOT_FOUND }, 404);
    const { audienceIds, spaceId } = c.req.valid('json');
    const saved = await setConnectionAudiences(getDb(), orgId, connectionId, audienceIds, spaceId);
    if (!saved) return c.json({ error: 'One of those audiences was not found.' }, 400);
    return c.json({ ok: true });
  },
);

const checkBody = z.object({
  pairs: z
    .array(z.object({ channelId: z.string().uuid(), connectionId: z.string().uuid() }))
    .min(1)
    .max(200),
  fresh: z.boolean().default(false),
});

connectionsRoute.post(
  '/check',
  requireSender('Only people who can send announcements can check a bot or app.'),
  zValidator('json', checkBody),
  async (c) => {
    const { pairs, fresh } = c.req.valid('json');
    return c.json({ results: await checkPresence(getDb(), c.get('orgId'), pairs, { fresh }) });
  },
);

connectionsRoute.get(
  '/:connectionId/delete-preview',
  requireConnectorAdmin,
  zValidator('param', connectionParam),
  async (c) => {
    const preview = await deletePreview(getDb(), c.get('orgId'), c.req.valid('param').connectionId);
    if (preview === 'not_found') return c.json({ error: NOT_FOUND }, 404);
    if (preview === 'shared') return c.json({ error: SHARED_CANNOT_BE_DELETED }, 400);
    return c.json(preview);
  },
);

connectionsRoute.delete('/:connectionId', requireConnectorAdmin, zValidator('param', connectionParam), async (c) => {
  const outcome = await deleteConnection(getDb(), c.get('orgId'), c.req.valid('param').connectionId);
  if (outcome === 'not_found') return c.json({ error: NOT_FOUND }, 404);
  if (outcome === 'shared') return c.json({ error: SHARED_CANNOT_BE_DELETED }, 400);
  return c.json({ ok: true });
});
