import { Hono } from 'hono';
import { z } from 'zod';
import { eq, and, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  partnerFieldDefinitions,
  partnerCustomFields,
  partnerSegments,
  designatedContacts,
  partners,
  spaces,
} from '../db/index.js';
import type { Context } from 'hono';

export const personalizationRoute = new Hono();

// ── Auth helper ──────────────────────────────────────────────────────────────

function getSession(c: Context): { userId: string; orgId: string } | null {
  return c.get('session') as { userId: string; orgId: string } | null;
}

// ── Field Definitions ────────────────────────────────────────────────────────

const fieldDefBodySchema = z.object({
  slug: z.string().min(1).max(50).regex(/^[a-z0-9_]+$/, 'slug must be lowercase letters, numbers, and underscores'),
  label: z.string().min(1).max(100),
  fieldType: z.enum(['text', 'number', 'date', 'boolean']).default('text'),
  required: z.boolean().default(false),
});

personalizationRoute.get('/spaces/:spaceId/field-definitions', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const defs = await db.query.partnerFieldDefinitions.findMany({
    where: eq(partnerFieldDefinitions.spaceId, spaceId),
    orderBy: (t, { asc }) => [asc(t.label)],
  });
  return c.json({ fieldDefinitions: defs });
});

personalizationRoute.post('/spaces/:spaceId/field-definitions', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = fieldDefBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  try {
    const [def] = await db.insert(partnerFieldDefinitions).values({
      spaceId,
      slug: parsed.data.slug,
      label: parsed.data.label,
      fieldType: parsed.data.fieldType,
      required: parsed.data.required,
    }).returning();
    return c.json({ fieldDefinition: def }, 201);
  } catch {
    return c.json({ error: 'A field with that slug already exists in this space' }, 409);
  }
});

personalizationRoute.put('/spaces/:spaceId/field-definitions/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = z.object({ label: z.string().min(1).max(100), required: z.boolean() }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const [updated] = await db.update(partnerFieldDefinitions)
    .set({ label: parsed.data.label, required: parsed.data.required })
    .where(and(eq(partnerFieldDefinitions.id, id), eq(partnerFieldDefinitions.spaceId, spaceId)))
    .returning();
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ fieldDefinition: updated });
});

personalizationRoute.delete('/spaces/:spaceId/field-definitions/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  await db.delete(partnerFieldDefinitions)
    .where(and(eq(partnerFieldDefinitions.id, id), eq(partnerFieldDefinitions.spaceId, spaceId)));
  return c.json({ ok: true });
});

// ── Custom Field Values ───────────────────────────────────────────────────────

personalizationRoute.get('/partners/:partnerId/custom-fields', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const values = await db
    .select({
      id: partnerCustomFields.id,
      fieldDefId: partnerCustomFields.fieldDefId,
      value: partnerCustomFields.value,
      updatedAt: partnerCustomFields.updatedAt,
      slug: partnerFieldDefinitions.slug,
      label: partnerFieldDefinitions.label,
      fieldType: partnerFieldDefinitions.fieldType,
      required: partnerFieldDefinitions.required,
    })
    .from(partnerCustomFields)
    .innerJoin(partnerFieldDefinitions, eq(partnerCustomFields.fieldDefId, partnerFieldDefinitions.id))
    .where(eq(partnerCustomFields.partnerId, partnerId));
  return c.json({ customFields: values });
});

personalizationRoute.put('/partners/:partnerId/custom-fields/:fieldDefId', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId, fieldDefId } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = z.object({ value: z.string().nullable() }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: 'Invalid input' }, 400);
  const [upserted] = await db.insert(partnerCustomFields)
    .values({ partnerId, fieldDefId, value: parsed.data.value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [partnerCustomFields.partnerId, partnerCustomFields.fieldDefId],
      set: { value: parsed.data.value, updatedAt: new Date() },
    })
    .returning();
  return c.json({ customField: upserted });
});

// ── Segments ─────────────────────────────────────────────────────────────────

const segmentRuleSchema = z.array(z.object({
  field: z.string(),
  op: z.enum(['is', 'is_not', 'contains', 'starts_with', 'is_set', 'is_not_set']),
  value: z.string().optional(),
}));

const segmentBodySchema = z.object({
  name: z.string().min(1).max(100),
  rules: segmentRuleSchema,
});

personalizationRoute.get('/spaces/:spaceId/segments', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const segs = await db.query.partnerSegments.findMany({
    where: eq(partnerSegments.spaceId, spaceId),
    orderBy: (t, { asc }) => [asc(t.name)],
  });
  return c.json({ segments: segs });
});

personalizationRoute.post('/spaces/:spaceId/segments', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = segmentBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const [seg] = await db.insert(partnerSegments).values({
    spaceId,
    name: parsed.data.name,
    rules: parsed.data.rules,
  }).returning();
  return c.json({ segment: seg }, 201);
});

personalizationRoute.put('/spaces/:spaceId/segments/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = segmentBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const [updated] = await db.update(partnerSegments)
    .set({ name: parsed.data.name, rules: parsed.data.rules })
    .where(and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)))
    .returning();
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ segment: updated });
});

personalizationRoute.delete('/spaces/:spaceId/segments/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  await db.delete(partnerSegments).where(and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)));
  return c.json({ ok: true });
});

// Evaluate a segment — returns partner IDs that match its rules
personalizationRoute.get('/spaces/:spaceId/segments/:id/partners', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, spaceId) });
  if (!space || space.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const seg = await db.query.partnerSegments.findFirst({
    where: and(eq(partnerSegments.id, id), eq(partnerSegments.spaceId, spaceId)),
  });
  if (!seg) return c.json({ error: 'Not found' }, 404);

  const allPartners = await db.query.partners.findMany({ where: eq(partners.orgId, session.orgId) });
  const rules = seg.rules as Array<{ field: string; op: string; value?: string }>;

  const matched = allPartners.filter(p => {
    if (rules.length === 0) return true;
    return rules.every(rule => {
      const meta = p.meta as Record<string, unknown> | null;
      const fieldVal: string = rule.field === 'name' ? p.name
        : rule.field === 'timezone' ? (p.timezone ?? '')
        : String(meta?.[rule.field] ?? '');
      const v = (rule.value ?? '').toLowerCase();
      const fv = fieldVal.toLowerCase();
      switch (rule.op) {
        case 'is': return fv === v;
        case 'is_not': return fv !== v;
        case 'contains': return fv.includes(v);
        case 'starts_with': return fv.startsWith(v);
        case 'is_set': return fv.length > 0;
        case 'is_not_set': return fv.length === 0;
        default: return true;
      }
    });
  });

  return c.json({ partnerIds: matched.map(p => p.id), count: matched.length });
});

// ── Designated Contacts ───────────────────────────────────────────────────────

const contactBodySchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  platform: z.enum(['slack', 'telegram', 'whatsapp', 'email', 'sms', 'teams', 'discord']).optional(),
  platformId: z.string().optional(),
  isPrimary: z.boolean().default(false),
});

personalizationRoute.get('/partners/:partnerId/designated-contacts', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const contacts = await db.query.designatedContacts.findMany({
    where: eq(designatedContacts.partnerId, partnerId),
    orderBy: (t, { desc, asc }) => [desc(t.isPrimary), asc(t.name)],
  });
  return c.json({ contacts });
});

personalizationRoute.post('/partners/:partnerId/designated-contacts', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = contactBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  if (parsed.data.isPrimary) {
    // Clear existing primary
    await db.update(designatedContacts)
      .set({ isPrimary: false })
      .where(eq(designatedContacts.partnerId, partnerId));
  }
  const [contact] = await db.insert(designatedContacts).values({
    partnerId,
    name: parsed.data.name,
    ...(parsed.data.email !== undefined && { email: parsed.data.email }),
    ...(parsed.data.phone !== undefined && { phone: parsed.data.phone }),
    ...(parsed.data.platform !== undefined && { platform: parsed.data.platform }),
    ...(parsed.data.platformId !== undefined && { platformId: parsed.data.platformId }),
    isPrimary: parsed.data.isPrimary,
  }).returning();
  return c.json({ contact }, 201);
});

personalizationRoute.put('/partners/:partnerId/designated-contacts/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId, id } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  const parsed = contactBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  if (parsed.data.isPrimary) {
    await db.update(designatedContacts)
      .set({ isPrimary: false })
      .where(and(eq(designatedContacts.partnerId, partnerId)));
  }
  const [updated] = await db.update(designatedContacts)
    .set({
      name: parsed.data.name,
      ...(parsed.data.email !== undefined && { email: parsed.data.email }),
      ...(parsed.data.phone !== undefined && { phone: parsed.data.phone }),
      ...(parsed.data.platform !== undefined && { platform: parsed.data.platform }),
      ...(parsed.data.platformId !== undefined && { platformId: parsed.data.platformId }),
      isPrimary: parsed.data.isPrimary,
    })
    .where(and(eq(designatedContacts.id, id), eq(designatedContacts.partnerId, partnerId)))
    .returning();
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ contact: updated });
});

personalizationRoute.delete('/partners/:partnerId/designated-contacts/:id', async c => {
  const session = getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);
  const db = getDb();
  const { partnerId, id } = c.req.param();
  const partner = await db.query.partners.findFirst({ where: eq(partners.id, partnerId) });
  if (!partner || partner.orgId !== session.orgId) return c.json({ error: 'Not found' }, 404);
  await db.delete(designatedContacts)
    .where(and(eq(designatedContacts.id, id), eq(designatedContacts.partnerId, partnerId)));
  return c.json({ ok: true });
});
