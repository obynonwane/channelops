import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { requireConnectorAdmin } from '../middleware/space-access.js';
import { getWhatsAppConnection } from '../repositories/platform-connections.js';
import {
  applyMetaTemplateStatus,
  createTemplate,
  deleteTemplate,
  getNoticeTemplate,
  getTemplate,
  listTemplatesForConnection,
} from '../repositories/whatsapp.js';
import type { HonoEnv } from '../hono-types.js';
import { decryptSecret } from '../lib/secrets.js';
import { graphApiBase, metaReason, readMetaError } from '../lib/whatsapp-graph.js';
import {
  NOTICE_TEMPLATE_BODY,
  NOTICE_TEMPLATE_EXAMPLE,
  NOTICE_TEMPLATE_LANGUAGE,
  NOTICE_TEMPLATE_NAME,
} from '../lib/whatsapp-notice.js';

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

type Ctx = NonNullable<Awaited<ReturnType<typeof getConnectionAndToken>>>;
type Submission = {
  name: string;
  category: string;
  language: string;
  components: unknown[];
};

const NEEDS_ACCOUNT_ID = 'Add your Business Account ID first. It is on the template screen.';

/** Sends a template to Meta. A refusal is returned as words the customer can act on, and nothing is stored. */
async function submitToMeta(ctx: Ctx, body: Submission): Promise<{ id: string | undefined; status: string } | string> {
  let res: Response;
  try {
    res = await fetch(`${graphApiBase()}/${ctx.wabaId}/message_templates`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return 'WhatsApp could not be reached. Try again in a moment.';
  }
  if (!res.ok) {
    const { code, text, userText } = await readMetaError(res);
    console.warn(`WhatsApp template refused: ${text}`);
    return `WhatsApp did not accept this template. ${userText ?? metaReason(code, res.status)}`;
  }
  const data = (await res.json()) as Record<string, unknown>;
  return { id: data['id'] as string | undefined, status: (data['status'] as string | undefined) ?? 'PENDING' };
}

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
  requireConnectorAdmin,
  zValidator('json', createTemplateSchema),
  async (c) => {
    const orgId = c.get('orgId');
    const { connectionId } = c.req.param();
    const body = c.req.valid('json');
    const db = getDb();

    const ctx = await getConnectionAndToken(db, connectionId, orgId);
    if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);
    if (!ctx.wabaId) return c.json({ error: NEEDS_ACCOUNT_ID }, 400);

    const components: unknown[] = [];
    if (body.headerText) components.push({ type: 'HEADER', format: 'TEXT', text: body.headerText });
    components.push({ type: 'BODY', text: body.bodyText });
    if (body.footerText) components.push({ type: 'FOOTER', text: body.footerText });

    const sent = await submitToMeta(ctx, {
      name: body.name,
      language: body.language,
      category: body.category,
      components,
    });
    if (typeof sent === 'string') return c.json({ error: sent }, 502);

    const template = await createTemplate(db, {
      orgId,
      connectionId,
      templateName: body.name,
      templateId: sent.id,
      language: body.language,
      category: body.category,
      status: sent.status,
      headerText: body.headerText,
      bodyText: body.bodyText,
      footerText: body.footerText,
    });
    return c.json({ template }, 201);
  },
);

// ── The short notice sent to someone who has not written in the last 24 hours ─

whatsappTemplatesRoute.post('/:connectionId/templates/notice', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const db = getDb();

  const ctx = await getConnectionAndToken(db, connectionId, orgId);
  if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);
  if (!ctx.wabaId) return c.json({ error: NEEDS_ACCOUNT_ID }, 400);

  const existing = await getNoticeTemplate(db, orgId, connectionId, NOTICE_TEMPLATE_NAME);
  if (existing && existing.status !== 'REJECTED') return c.json({ template: existing });

  const sent = await submitToMeta(ctx, {
    name: NOTICE_TEMPLATE_NAME,
    language: NOTICE_TEMPLATE_LANGUAGE,
    category: 'UTILITY',
    components: [{ type: 'BODY', text: NOTICE_TEMPLATE_BODY, example: { body_text: [NOTICE_TEMPLATE_EXAMPLE] } }],
  });
  if (typeof sent === 'string') return c.json({ error: sent }, 502);

  if (existing) await deleteTemplate(db, orgId, existing.id);
  const template = await createTemplate(db, {
    orgId,
    connectionId,
    templateName: NOTICE_TEMPLATE_NAME,
    templateId: sent.id,
    language: NOTICE_TEMPLATE_LANGUAGE,
    category: 'UTILITY',
    status: sent.status,
    bodyText: NOTICE_TEMPLATE_BODY,
  });
  return c.json({ template }, 201);
});

// ── Sync template statuses from Meta ────────────────────────────────────────

whatsappTemplatesRoute.post('/:connectionId/templates/sync', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId } = c.req.param();
  const db = getDb();

  const ctx = await getConnectionAndToken(db, connectionId, orgId);
  if (!ctx) return c.json({ error: 'WhatsApp connection not found' }, 404);

  if (!ctx.wabaId) return c.json({ error: NEEDS_ACCOUNT_ID }, 400);

  let synced = 0;
  try {
    const res = await fetch(
      `${graphApiBase()}/${ctx.wabaId}/message_templates?fields=name,status,id,components,language,category&limit=100`,
      { headers: { Authorization: `Bearer ${ctx.token}` } },
    );
    if (!res.ok) return c.json({ error: metaReason((await readMetaError(res)).code, res.status) }, 502);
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

whatsappTemplatesRoute.delete('/:connectionId/templates/:templateId', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const { connectionId, templateId } = c.req.param();
  const db = getDb();

  const template = await getTemplate(db, orgId, connectionId, templateId);
  if (!template) return c.json({ error: 'Template not found' }, 404);

  const ctx = await getConnectionAndToken(db, connectionId, orgId);
  if (ctx?.wabaId && template.templateName) {
    try {
      await fetch(
        `${graphApiBase()}/${ctx.wabaId}/message_templates?name=${encodeURIComponent(template.templateName)}&hsm_id=${template.templateId ?? ''}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${ctx.token}` } },
      );
    } catch {
      // Best-effort — still delete locally
    }
  }

  await deleteTemplate(db, orgId, templateId);
  return c.json({ ok: true });
});
