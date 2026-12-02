import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getPartner, listAllPartners } from '../repositories/partners.js';
import {
  clearPrimaryContact,
  createDesignatedContact,
  createFieldDefinition,
  createSegment,
  deleteDesignatedContact,
  deleteFieldDefinition,
  deleteSegment,
  getDesignatedContact,
  getFieldDefinition,
  getSegment,
  listDesignatedContacts,
  listFieldDefinitions,
  listPartnerCustomFields,
  listSegments,
  updateDesignatedContact,
  updateFieldDefinition,
  updateSegment,
  upsertPartnerCustomField,
} from '../repositories/personalization.js';
import { getSpace } from '../repositories/spaces.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import type { HonoEnv } from '../hono-types.js';

export const personalizationRoute = new Hono<HonoEnv>();
personalizationRoute.use(orgContext);

// ── Field Definitions ────────────────────────────────────────────────────────

const fieldDefBodySchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9_]+$/, 'slug must be lowercase letters, numbers, and underscores'),
  label: z.string().min(1).max(100),
  fieldType: z.enum(['text', 'number', 'date', 'boolean']).default('text'),
  required: z.boolean().default(false),
});

personalizationRoute.get('/spaces/:spaceId/field-definitions', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const defs = await listFieldDefinitions(db, spaceId);
  return c.json({ fieldDefinitions: defs });
});

personalizationRoute.post('/spaces/:spaceId/field-definitions', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const parsed = fieldDefBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  try {
    const def = await createFieldDefinition(db, {
      spaceId,
      slug: parsed.data.slug,
      label: parsed.data.label,
      fieldType: parsed.data.fieldType,
      required: parsed.data.required,
    });
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'custom_field.created',
      spaceId,
      targetType: 'custom_field',
      targetId: def!.id,
      metadata: { label: parsed.data.label, slug: parsed.data.slug },
    });
    return c.json({ fieldDefinition: def }, 201);
  } catch {
    return c.json({ error: 'A field with that slug already exists in this space' }, 409);
  }
});

personalizationRoute.put('/spaces/:spaceId/field-definitions/:id', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const parsed = z.object({ label: z.string().min(1).max(100), required: z.boolean() }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const updated = await updateFieldDefinition(db, spaceId, id, {
    label: parsed.data.label,
    required: parsed.data.required,
  });
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ fieldDefinition: updated });
});

personalizationRoute.delete('/spaces/:spaceId/field-definitions/:id', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const def = await getFieldDefinition(db, spaceId, id);
  await deleteFieldDefinition(db, spaceId, id);
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'custom_field.deleted',
    spaceId,
    targetType: 'custom_field',
    targetId: id,
    metadata: { label: def?.label, slug: def?.slug },
  });
  return c.json({ ok: true });
});

// ── Custom Field Values ───────────────────────────────────────────────────────

personalizationRoute.get('/partners/:partnerId/custom-fields', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  const values = await listPartnerCustomFields(db, partnerId);
  return c.json({ customFields: values });
});

personalizationRoute.put('/partners/:partnerId/custom-fields/:fieldDefId', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId, fieldDefId } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  const parsed = z.object({ value: z.string().nullable() }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: 'Invalid input' }, 400);
  const upserted = await upsertPartnerCustomField(db, partnerId, fieldDefId, parsed.data.value);
  return c.json({ customField: upserted });
});

// ── Segments ─────────────────────────────────────────────────────────────────

const segmentRuleSchema = z.array(
  z.object({
    field: z.string(),
    op: z.enum(['is', 'is_not', 'contains', 'starts_with', 'is_set', 'is_not_set']),
    value: z.string().optional(),
  }),
);

const segmentBodySchema = z.object({
  name: z.string().min(1).max(100),
  rules: segmentRuleSchema,
});

personalizationRoute.get('/spaces/:spaceId/segments', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const segs = await listSegments(db, spaceId);
  return c.json({ segments: segs });
});

personalizationRoute.post('/spaces/:spaceId/segments', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();
  const { spaceId } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const parsed = segmentBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const seg = await createSegment(db, { spaceId, name: parsed.data.name, rules: parsed.data.rules });
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'segment.created',
    spaceId,
    targetType: 'segment',
    targetId: seg!.id,
    metadata: { name: parsed.data.name },
  });
  return c.json({ segment: seg }, 201);
});

personalizationRoute.put('/spaces/:spaceId/segments/:id', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const parsed = segmentBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const updated = await updateSegment(db, spaceId, id, { name: parsed.data.name, rules: parsed.data.rules });
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ segment: updated });
});

personalizationRoute.delete('/spaces/:spaceId/segments/:id', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const seg = await getSegment(db, spaceId, id);
  await deleteSegment(db, spaceId, id);
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'segment.deleted',
    spaceId,
    targetType: 'segment',
    targetId: id,
    metadata: { name: seg?.name },
  });
  return c.json({ ok: true });
});

// Evaluate a segment — returns partner IDs that match its rules
personalizationRoute.get('/spaces/:spaceId/segments/:id/partners', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId, id } = c.req.param();
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  const seg = await getSegment(db, spaceId, id);
  if (!seg) return c.json({ error: 'Not found' }, 404);

  const allPartners = await listAllPartners(db, orgId);
  const rules = seg.rules as Array<{ field: string; op: string; value?: string }>;

  const matched = allPartners.filter((p) => {
    if (rules.length === 0) return true;
    return rules.every((rule) => {
      const meta = p.meta as Record<string, unknown> | null;
      const fieldVal: string =
        rule.field === 'name'
          ? p.name
          : rule.field === 'timezone'
            ? (p.timezone ?? '')
            : String(meta?.[rule.field] ?? '');
      const v = (rule.value ?? '').toLowerCase();
      const fv = fieldVal.toLowerCase();
      switch (rule.op) {
        case 'is':
          return fv === v;
        case 'is_not':
          return fv !== v;
        case 'contains':
          return fv.includes(v);
        case 'starts_with':
          return fv.startsWith(v);
        case 'is_set':
          return fv.length > 0;
        case 'is_not_set':
          return fv.length === 0;
        default:
          return true;
      }
    });
  });

  return c.json({ partnerIds: matched.map((p) => p.id), count: matched.length });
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

personalizationRoute.get('/partners/:partnerId/designated-contacts', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  const contacts = await listDesignatedContacts(db, partnerId);
  return c.json({ contacts });
});

personalizationRoute.post('/partners/:partnerId/designated-contacts', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  const parsed = contactBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  if (parsed.data.isPrimary) {
    // Clear existing primary
    await clearPrimaryContact(db, partnerId);
  }
  const contact = await createDesignatedContact(db, partnerId, parsed.data);
  return c.json({ contact }, 201);
});

personalizationRoute.put('/partners/:partnerId/designated-contacts/:id', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId, id } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  const parsed = contactBodySchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  if (parsed.data.isPrimary) {
    await clearPrimaryContact(db, partnerId);
  }
  const updated = await updateDesignatedContact(db, partnerId, id, parsed.data);
  if (!updated) return c.json({ error: 'Not found' }, 404);
  return c.json({ contact: updated });
});

personalizationRoute.delete('/partners/:partnerId/designated-contacts/:id', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId, id } = c.req.param();
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);
  await deleteDesignatedContact(db, partnerId, id);
  return c.json({ ok: true });
});

// POST /api/personalization/partners/:partnerId/designated-contacts/:id/verify
// Sends a platform-specific verification ping to the designated contact.
personalizationRoute.post('/partners/:partnerId/designated-contacts/:id/verify', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { partnerId, id } = c.req.param();

  const partner = await getPartner(db, orgId, partnerId);
  if (!partner) return c.json({ error: 'Not found' }, 404);

  const contact = await getDesignatedContact(db, partnerId, id);
  if (!contact) return c.json({ error: 'Contact not found' }, 404);

  const platform = contact.platform;

  if (platform === 'whatsapp' && contact.phone) {
    const waToken = process.env['WHATSAPP_VERIFICATION_BOT_TOKEN'];
    const phoneNumberId = process.env['WHATSAPP_VERIFICATION_PHONE_NUMBER_ID'];
    if (waToken && phoneNumberId) {
      const body = `ChannelOps verification: You have been set as the designated contact for ${partner.name ?? 'your partner'}. Reply "CONFIRM" to verify.`;
      await fetch(`https://graph.facebook.com/v19.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: contact.phone,
          type: 'text',
          text: { body },
        }),
      });
    }
    return c.json({ ok: true, method: 'whatsapp_sms', to: contact.phone });
  }

  if (platform === 'sms' && contact.phone) {
    const accountSid = process.env['TWILIO_ACCOUNT_SID'];
    const authToken = process.env['TWILIO_AUTH_TOKEN'];
    const fromNumber = process.env['TWILIO_FROM_NUMBER'];
    if (accountSid && authToken && fromNumber) {
      const body = `[ChannelOps] You have been set as the designated contact for ${partner.name ?? 'your partner'}. Reply CONFIRM to verify.`;
      const creds = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ From: fromNumber, To: contact.phone, Body: body }).toString(),
      });
    }
    return c.json({ ok: true, method: 'sms', to: contact.phone });
  }

  if (platform === 'email' && contact.email) {
    const resendKey = process.env['RESEND_API_KEY'];
    const emailFrom = process.env['EMAIL_FROM'] ?? 'no-reply@channelops.io';
    if (resendKey) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: emailFrom,
          to: contact.email,
          subject: 'ChannelOps — Verify as designated contact',
          html: `<p>You have been set as the designated contact for <strong>${partner.name ?? 'a partner'}</strong> in ChannelOps.</p><p>This means you will receive confirmation requests and escalations on their behalf.</p><p>If this is correct, no action is needed. If you believe this is an error, contact your account manager.</p>`,
        }),
      });
    }
    return c.json({ ok: true, method: 'email', to: contact.email });
  }

  return c.json(
    { ok: false, error: 'No suitable verification method for this contact (no email/phone or unsupported platform)' },
    400,
  );
});
