import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { getDb } from '../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { callerOf, canDraftInSpace, resolveSpaceScope } from '../lib/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import { recordImage } from '../services/email-images.js';
import { designsPage } from '../services/small-lists.js';
import {
  NO_ACCESS_TO_CHANGE,
  changeDesign,
  copyDesign,
  createDesign,
  hasForeignImage,
  mayChangeDesign,
  removeDesign,
  visibleDesign,
} from '../services/email-designs.js';
import { designContentSchema, signatureSchema } from '../services/email-design/schema.js';
import { renderEmail } from '../services/email-design/render.js';
import { IMAGE_TOO_BIG_MESSAGE, MAX_IMAGE_BYTES, storeDesignImage } from '../services/email-design/images.js';
import type { HonoEnv } from '../hono-types.js';

export const emailDesignsRoute = new Hono<HonoEnv>();
emailDesignsRoute.use(orgContext);

const name = z.string().trim().min(1, 'Give the design a name.').max(80);
const NOT_FOUND = { error: 'Not found' };

emailDesignsRoute.get(
  '/',
  zValidator('query', pageQuery.extend({ spaceId: z.string().uuid().optional() })),
  async (c) => {
    const query = c.req.valid('query');
    const db = getDb();
    const scope = await resolveSpaceScope(db, callerOf(c), query.spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const page = await designsPage(db, c.get('orgId'), query, scope);
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const { items, ...rest } = page;
    return c.json({ designs: items, ...rest });
  },
);

const previewSchema = z.object({
  spaceId: z.string().uuid().optional(),
  design: designContentSchema,
  signature: signatureSchema.default(''),
  subject: z.string().max(300).default(''),
  bodyText: z.string().max(50_000).default(''),
  ack: z.boolean().default(false),
});

const jsonBodyLimit = bodyLimit({
  maxSize: 1024 * 1024,
  onError: (c) => c.json({ error: 'This design is too large. Remove some blocks or rows.' }, 413),
});

emailDesignsRoute.post('/preview', jsonBodyLimit, zValidator('json', previewSchema), async (c) => {
  const body = c.req.valid('json');
  const db = getDb();
  const caller = callerOf(c);
  const scope = await resolveSpaceScope(db, caller, body.spaceId);
  if (!body.spaceId || scope === undefined) return c.json({ error: 'Space not found' }, 404);
  if (!(await canDraftInSpace(db, caller.userId, caller.orgRole, body.spaceId))) {
    return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
  }
  if (hasForeignImage(caller.orgId, body.design))
    return c.json({ error: 'Pictures must be uploaded to ChannelOps first.' }, 400);
  const rendered = await renderEmail({
    design: body.design,
    signature: body.signature,
    subject: body.subject,
    bodyText: body.bodyText,
    orgName: 'Your organisation',
    ack: body.ack,
  });
  return c.json({
    html: rendered.html,
    text: rendered.text,
    bytes: rendered.bytes,
    warnings: rendered.warnings,
    tooLarge: rendered.tooLarge,
  });
});

const imageBodyLimit = bodyLimit({
  maxSize: MAX_IMAGE_BYTES + 64 * 1024,
  onError: (c) => c.json({ error: IMAGE_TOO_BIG_MESSAGE }, 400),
});

emailDesignsRoute.post('/images', imageBodyLimit, async (c) => {
  const db = getDb();
  const caller = callerOf(c);
  const spaceId = c.req.query('spaceId');
  if (!spaceId || !(await resolveSpaceScope(db, caller, spaceId))) return c.json({ error: 'Space not found' }, 404);
  if (!(await canDraftInSpace(db, caller.userId, caller.orgRole, spaceId))) {
    return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
  }
  const file = await c.req.formData().then(
    (form) => form.get('file'),
    () => null,
  );
  if (!(file instanceof File)) return c.json({ error: 'Choose a picture to upload.' }, 400);
  if (file.size > MAX_IMAGE_BYTES) return c.json({ error: IMAGE_TOO_BIG_MESSAGE }, 400);
  const stored = await storeDesignImage(caller.orgId, Buffer.from(await file.arrayBuffer()));
  if (!stored.ok) return c.json({ error: stored.error }, stored.status);
  const image = await recordImage(db, caller, { spaceId, url: stored.url, name: file.name, sizeBytes: file.size });
  return c.json({ url: stored.url, image }, 201);
});

emailDesignsRoute.get('/:id', async (c) => {
  const design = await visibleDesign(getDb(), callerOf(c), c.req.param('id'));
  return design ? c.json({ design }) : c.json(NOT_FOUND, 404);
});

emailDesignsRoute.post(
  '/',
  jsonBodyLimit,
  zValidator('json', z.object({ spaceId: z.string().uuid().optional(), name, content: designContentSchema })),
  async (c) => {
    const created = await createDesign(getDb(), callerOf(c), c.req.valid('json'));
    return created.ok ? c.json({ design: created.value }, 201) : c.json({ error: created.error }, created.status);
  },
);

emailDesignsRoute.post('/:id/copy', async (c) => {
  const db = getDb();
  const caller = callerOf(c);
  const design = await visibleDesign(db, caller, c.req.param('id'));
  if (!design) return c.json(NOT_FOUND, 404);
  if (!(await canDraftInSpace(db, caller.userId, caller.orgRole, design.spaceId)))
    return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
  const copy = await copyDesign(db, caller, design);
  return copy.ok ? c.json({ design: copy.value }, 201) : c.json({ error: copy.error }, copy.status);
});

emailDesignsRoute.patch(
  '/:id',
  jsonBodyLimit,
  zValidator('json', z.object({ name: name.optional(), content: designContentSchema.optional() })),
  async (c) => {
    const db = getDb();
    const caller = callerOf(c);
    const design = await visibleDesign(db, caller, c.req.param('id'));
    if (!design) return c.json(NOT_FOUND, 404);
    if (!(await mayChangeDesign(db, caller, design))) return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
    const changed = await changeDesign(db, caller, design, c.req.valid('json'));
    return changed.ok ? c.json({ design: changed.value }) : c.json({ error: changed.error }, changed.status);
  },
);

emailDesignsRoute.delete('/:id', async (c) => {
  const db = getDb();
  const caller = callerOf(c);
  const design = await visibleDesign(db, caller, c.req.param('id'));
  if (!design) return c.json(NOT_FOUND, 404);
  if (!(await mayChangeDesign(db, caller, design))) return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
  await removeDesign(db, caller.orgId, design.id);
  return c.json({ ok: true });
});
