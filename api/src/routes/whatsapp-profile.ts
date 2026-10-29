import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { platformConnections, decryptSecret } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

const META_API = 'https://graph.facebook.com/v19.0';

export const whatsappProfileRoute = new Hono<HonoEnv>();

async function getWAContext(
  db: ReturnType<typeof getDb>,
  connectionId: string,
  orgId: string
): Promise<{ token: string; phoneNumberId: string } | null> {
  const conn = await db.query.platformConnections.findFirst({
    where: and(
      eq(platformConnections.id, connectionId),
      eq(platformConnections.orgId, orgId),
      eq(platformConnections.platform, 'whatsapp')
    ),
  });
  if (!conn) return null;
  const meta = conn.meta as Record<string, string> | null;
  const encToken = meta?.['token'] ?? '';
  if (!encToken) return null;
  return { token: decryptSecret(encToken), phoneNumberId: meta?.['phoneNumberId'] ?? '' };
}

// ── Get business profile ─────────────────────────────────────────────────────

whatsappProfileRoute.get('/:connectionId/profile', orgContext, async c => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const db = getDb();

  const ctx = await getWAContext(db, connectionId, orgId);
  if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);
  if (!ctx.phoneNumberId) return c.json({ error: 'phoneNumberId not configured' }, 400);

  try {
    const res = await fetch(
      `${META_API}/${ctx.phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
      { headers: { Authorization: `Bearer ${ctx.token}` } }
    );
    const data = await res.json() as Record<string, unknown>;
    const profile = (data['data'] as unknown[])?.[0] ?? data;
    return c.json({ profile });
  } catch {
    return c.json({ error: 'Failed to fetch business profile from Meta' }, 502);
  }
});

// ── Update business profile ──────────────────────────────────────────────────

const updateProfileSchema = z.object({
  about:       z.string().max(139).optional(),
  description: z.string().max(512).optional(),
  email:       z.string().email().optional(),
  address:     z.string().max(256).optional(),
  websites:    z.array(z.string().url()).max(2).optional(),
  vertical:    z.string().optional(),
});

whatsappProfileRoute.patch('/:connectionId/profile', orgContext, zValidator('json', updateProfileSchema), async c => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const body = c.req.valid('json');
  const db = getDb();

  const ctx = await getWAContext(db, connectionId, orgId);
  if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);
  if (!ctx.phoneNumberId) return c.json({ error: 'phoneNumberId not configured' }, 400);

  const updateFields: Record<string, unknown> = { messaging_product: 'whatsapp' };
  if (body.about !== undefined) updateFields['about'] = body.about;
  if (body.description !== undefined) updateFields['description'] = body.description;
  if (body.email !== undefined) updateFields['email'] = body.email;
  if (body.address !== undefined) updateFields['address'] = body.address;
  if (body.websites !== undefined) updateFields['websites'] = body.websites;
  if (body.vertical !== undefined) updateFields['vertical'] = body.vertical;

  try {
    const res = await fetch(
      `${META_API}/${ctx.phoneNumberId}/whatsapp_business_profile`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(updateFields),
      }
    );
    if (!res.ok) {
      const err = await res.json() as Record<string, unknown>;
      return c.json({ error: String((err['error'] as Record<string, unknown>)?.['message'] ?? 'Meta API error') }, 400);
    }
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'Failed to update business profile' }, 502);
  }
});
