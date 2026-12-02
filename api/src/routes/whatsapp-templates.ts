import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { getWhatsAppConnection } from '../repositories/platform-connections.js';
import {
  applyMetaTemplateStatus,
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplatesForConnection,
} from '../repositories/whatsapp.js';
import type { HonoEnv } from '../hono-types.js';
import { decryptSecret } from '../lib/secrets.js';

const META_API = 'https://graph.facebook.com/v19.0';

export const whatsappTemplatesRoute = new Hono<HonoEnv>();

// ── helpers ──────────────────────────────────────────────────────────────────

async function getConnectionAndToken(
  db: ReturnType<typeof getDb>,
  connectionId: string,
  orgId: string,
): Promise<{
  conn: NonNullable<Awaited<ReturnType<typeof getWhatsAppConnection>>>;
  token: string;
  wabaId: string;
  phoneNumberId: string;
} | null> {
  const conn = await getWhatsAppConnection(db, connectionId, orgId);
  if (!conn) return null;
  const meta = conn.meta as Record<string, string> | null;
  const encToken = meta?.['token'] ?? '';
  if (!encToken) return null;
  const token = decryptSecret(encToken);
  const wabaId = meta?.['wabaId'] ?? '';
  const phoneNumberId = meta?.['phoneNumberId'] ?? '';
  return { conn, token, wabaId, phoneNumberId };
}

// ── List templates ───────────────────────────────────────────────────────────

whatsappTemplatesRoute.get('/:connectionId/templates', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const db = getDb();

  const templates = await listTemplatesForConnection(db, orgId, connectionId);

  return c.json({ templates });
});

// ── Submit new template to Meta ──────────────────────────────────────────────

const createTemplateSchema = z.object({
  name: z.string().regex(/^[a-z0-9_]+$/, 'Template name must be lowercase letters, numbers, and underscores only'),
  category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']).default('MARKETING'),
  language: z.string().default('en_US'),
  headerText: z.string().max(60).optional(),
  bodyText: z.string().min(1).max(1024),
  footerText: z.string().max(60).optional(),
});

whatsappTemplatesRoute.post(
  '/:connectionId/templates',
  orgContext,
  zValidator('json', createTemplateSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId } = c.req.param();
    const body = c.req.valid('json');
    const db = getDb();

    const ctx = await getConnectionAndToken(db, connectionId, orgId);
    if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);

    const components: unknown[] = [];
    if (body.headerText) {
      components.push({ type: 'HEADER', format: 'TEXT', text: body.headerText });
    }
    components.push({ type: 'BODY', text: body.bodyText });
    if (body.footerText) {
      components.push({ type: 'FOOTER', text: body.footerText });
    }

    let metaTemplateId: string | undefined;
    let status = 'PENDING';

    if (ctx.wabaId) {
      try {
        const res = await fetch(`${META_API}/${ctx.wabaId}/message_templates`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ctx.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: body.name,
            language: body.language,
            category: body.category,
            components,
          }),
        });
        const data = (await res.json()) as Record<string, unknown>;
        metaTemplateId = data['id'] as string | undefined;
        status = (data['status'] as string | undefined) ?? 'PENDING';
      } catch {
        // Proceed to store locally even if Meta call fails
      }
    }

    const template = await createTemplate(db, {
      orgId,
      connectionId,
      templateName: body.name,
      templateId: metaTemplateId,
      language: body.language,
      category: body.category,
      status,
      headerText: body.headerText,
      bodyText: body.bodyText,
      footerText: body.footerText,
    });

    return c.json({ template }, 201);
  },
);

// ── Sync template statuses from Meta ────────────────────────────────────────

whatsappTemplatesRoute.post('/:connectionId/templates/sync', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const db = getDb();

  const ctx = await getConnectionAndToken(db, connectionId, orgId);
  if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);

  if (!ctx.wabaId)
    return c.json(
      {
        error:
          'wabaId not configured on this connection. Edit the connection and add your WhatsApp Business Account ID.',
      },
      400,
    );

  let synced = 0;
  try {
    const res = await fetch(
      `${META_API}/${ctx.wabaId}/message_templates?fields=name,status,id,components,language,category&limit=100`,
      { headers: { Authorization: `Bearer ${ctx.token}` } },
    );
    const data = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const metaTemplates = data.data ?? [];

    for (const mt of metaTemplates) {
      const name = mt['name'] as string;
      const metaId = mt['id'] as string;
      const newStatus = (mt['status'] as string | undefined) ?? 'PENDING';

      await applyMetaTemplateStatus(db, orgId, connectionId, {
        templateName: name,
        status: newStatus,
        metaTemplateId: metaId,
      });
      synced++;
    }
  } catch {
    return c.json({ error: 'Failed to sync from Meta API' }, 502);
  }

  return c.json({ synced });
});

// ── Delete template ──────────────────────────────────────────────────────────

whatsappTemplatesRoute.delete('/:connectionId/templates/:templateId', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId, templateId } = c.req.param();
  const db = getDb();

  const template = await getTemplate(db, orgId, connectionId, templateId);
  if (!template) return c.json({ error: 'Template not found' }, 404);

  const ctx = await getConnectionAndToken(db, connectionId, orgId);
  if (ctx?.wabaId && template.templateName) {
    try {
      await fetch(
        `${META_API}/${ctx.wabaId}/message_templates?name=${encodeURIComponent(template.templateName)}&hsm_id=${template.templateId ?? ''}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${ctx.token}` } },
      );
    } catch {
      // Best-effort — still delete locally
    }
  }

  await deleteTemplate(db, orgId, templateId);
  return c.json({ ok: true });
});
