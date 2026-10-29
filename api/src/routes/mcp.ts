import { Hono } from 'hono';
import { createHash } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  apiKeys,
  channels,
  partners,
  announcements,
  deliveryLog,
  monitoredMessages,
  spaces,
  announcementAcks,
} from '../db/index.js';

export const mcpRoute = new Hono();

// ── Auth: Bearer token → resolve orgId ──────────────────────────────────────

type McpContext = { orgId: string; createdBy: string };

async function resolveApiKey(authHeader: string | undefined): Promise<McpContext | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;

  const keyHash = createHash('sha256').update(raw).digest('hex');
  const db = getDb();
  const row = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyHash, keyHash),
  });
  if (!row) return null;

  // Update lastUsedAt asynchronously (fire-and-forget)
  void db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));

  return { orgId: row.orgId, createdBy: row.createdBy };
}

// ── JSON-RPC helpers ──────────────────────────────────────────────────────────

function rpcOk(id: unknown, result: unknown) {
  return { jsonrpc: '2.0', id, result };
}

function rpcErr(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function textContent(text: string) {
  return { content: [{ type: 'text', text }] };
}

// ── Tool definitions ──────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'list_channels',
    description: 'List all connected channels in the workspace',
    inputSchema: {
      type: 'object',
      properties: {
        spaceId: { type: 'string', description: 'Filter by space ID (optional)' },
      },
    },
  },
  {
    name: 'list_partners',
    description: 'List partners (external stakeholders)',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max results (default 50, max 100)' },
        search: { type: 'string', description: 'Filter by name (optional)' },
      },
    },
  },
  {
    name: 'list_announcements',
    description: 'List recent announcements with delivery status',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max results (default 20, max 30)' },
        status: { type: 'string', description: 'Filter by status: draft|pending_approval|scheduled|sent|failed|cancelled' },
      },
    },
  },
  {
    name: 'get_delivery_stats',
    description: 'Get delivery statistics for an announcement',
    inputSchema: {
      type: 'object',
      properties: {
        announcementId: { type: 'string', description: 'Announcement ID (UUID)' },
      },
      required: ['announcementId'],
    },
  },
  {
    name: 'create_announcement',
    description: 'Create a new announcement draft',
    inputSchema: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Announcement title / subject' },
        body: { type: 'string', description: 'Announcement body (markdown)' },
        spaceId: { type: 'string', description: 'Space ID to create the draft in (UUID)' },
      },
      required: ['subject', 'body', 'spaceId'],
    },
  },
  {
    name: 'get_conversation_summary',
    description: 'Get a summary of monitored partner conversations',
    inputSchema: {
      type: 'object',
      properties: {
        spaceId: { type: 'string', description: 'Filter by space ID (optional)' },
      },
    },
  },
  {
    name: 'list_spaces',
    description: 'List all spaces (operational contexts) in this organisation',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'submit_for_approval',
    description: 'Submit a draft announcement for approval',
    inputSchema: {
      type: 'object',
      properties: {
        announcementId: { type: 'string', description: 'Announcement ID (UUID)' },
      },
      required: ['announcementId'],
    },
  },
  {
    name: 'check_ack_progress',
    description: 'Check acknowledgment progress for an announcement',
    inputSchema: {
      type: 'object',
      properties: {
        announcementId: { type: 'string', description: 'Announcement ID (UUID)' },
      },
      required: ['announcementId'],
    },
  },
] as const;

// ── Tool implementations ──────────────────────────────────────────────────────

async function toolListChannels(orgId: string, args: Record<string, unknown>) {
  const db = getDb();
  const rows = await db
    .select({
      id: channels.id,
      name: channels.name,
      platform: channels.platform,
      env: channels.env,
      createdAt: channels.createdAt,
    })
    .from(channels)
    .where(eq(channels.orgId, orgId))
    .limit(200);

  return textContent(JSON.stringify({ channels: rows }, null, 2));
}

async function toolListPartners(orgId: string, args: Record<string, unknown>) {
  const db = getDb();
  const limit = Math.min(Number(args['limit'] ?? 50), 100);
  const search = typeof args['search'] === 'string' ? args['search'] : undefined;

  const rows = await db
    .select({ id: partners.id, name: partners.name, timezone: partners.timezone, createdAt: partners.createdAt })
    .from(partners)
    .where(
      and(
        eq(partners.orgId, orgId),
        ...(search
          ? [sql`${partners.name} ILIKE ${'%' + search + '%'}`]
          : [])
      )
    )
    .limit(limit);

  return textContent(JSON.stringify({ partners: rows, count: rows.length }, null, 2));
}

async function toolListAnnouncements(orgId: string, args: Record<string, unknown>) {
  const db = getDb();
  const limit = Math.min(Number(args['limit'] ?? 20), 30);
  const status = typeof args['status'] === 'string' ? args['status'] : undefined;

  const rows = await db
    .select({
      id: announcements.id,
      title: announcements.title,
      status: announcements.status,
      spaceId: announcements.spaceId,
      sendAt: announcements.sendAt,
      createdAt: announcements.createdAt,
    })
    .from(announcements)
    .where(
      and(
        eq(announcements.orgId, orgId),
        ...(status ? [eq(announcements.status, status)] : [])
      )
    )
    .orderBy(sql`${announcements.createdAt} DESC`)
    .limit(limit);

  return textContent(JSON.stringify({ announcements: rows, count: rows.length }, null, 2));
}

async function toolGetDeliveryStats(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();

  // Verify announcement belongs to org
  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));

  const stats = await db
    .select({ status: deliveryLog.status, count: sql<number>`count(*)::int` })
    .from(deliveryLog)
    .where(eq(deliveryLog.announcementId, announcementId))
    .groupBy(deliveryLog.status);

  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const row of stats) {
    byStatus[row.status] = row.count;
    total += row.count;
  }

  return textContent(JSON.stringify({ announcementId, title: ann.title, total, byStatus }, null, 2));
}

async function toolCreateAnnouncement(orgId: string, userId: string, args: Record<string, unknown>) {
  const subject = typeof args['subject'] === 'string' ? args['subject'].trim() : '';
  const body = typeof args['body'] === 'string' ? args['body'].trim() : '';
  const spaceId = typeof args['spaceId'] === 'string' ? args['spaceId'].trim() : '';

  if (!subject || !body || !spaceId) {
    return textContent(JSON.stringify({ error: 'subject, body, and spaceId are required' }));
  }

  const db = getDb();
  const [created] = await db.insert(announcements).values({
    orgId,
    spaceId,
    title: subject,
    source: body,
    status: 'draft',
    createdBy: userId,
  }).returning({ id: announcements.id, createdAt: announcements.createdAt });

  if (!created) return textContent(JSON.stringify({ error: 'Failed to create announcement' }));

  return textContent(JSON.stringify({ id: created.id, status: 'draft', createdAt: created.createdAt }, null, 2));
}

async function toolGetConversationSummary(orgId: string, args: Record<string, unknown>) {
  const db = getDb();

  const stats = await db
    .select({ status: monitoredMessages.status, count: sql<number>`count(*)::int` })
    .from(monitoredMessages)
    .where(eq(monitoredMessages.orgId, orgId))
    .groupBy(monitoredMessages.status);

  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const row of stats) {
    byStatus[row.status] = row.count;
    total += row.count;
  }

  return textContent(JSON.stringify({ total, byStatus }, null, 2));
}

async function toolListSpaces(orgId: string) {
  const db = getDb();
  const rows = await db
    .select({ id: spaces.id, name: spaces.name, createdAt: spaces.createdAt })
    .from(spaces)
    .where(eq(spaces.orgId, orgId))
    .limit(50);
  return textContent(JSON.stringify({ spaces: rows, count: rows.length }, null, 2));
}

async function toolSubmitForApproval(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();
  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));
  if (ann.status !== 'draft') return textContent(JSON.stringify({ error: `Cannot submit: announcement is already "${ann.status}"` }));

  await db
    .update(announcements)
    .set({ status: 'pending_approval' })
    .where(eq(announcements.id, announcementId));

  return textContent(JSON.stringify({ ok: true, announcementId, status: 'pending_approval' }, null, 2));
}

async function toolCheckAckProgress(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();
  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
    columns: { id: true, title: true },
  });
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));

  const acks = await db
    .select({ status: announcementAcks.status })
    .from(announcementAcks)
    .where(eq(announcementAcks.announcementId, announcementId));

  const total = acks.length;
  const confirmed = acks.filter(a => a.status === 'acknowledged').length;
  const extended = acks.filter(a => a.status === 'extended').length;
  const pending = total - confirmed - extended;
  const rate = total > 0 ? Math.round((confirmed / total) * 100) : 0;

  return textContent(JSON.stringify({ announcementId, title: ann.title, total, confirmed, extended, pending, confirmationRate: `${rate}%` }, null, 2));
}

// ── MCP method handlers ───────────────────────────────────────────────────────

function handleInitialize(id: unknown) {
  return rpcOk(id, {
    protocolVersion: '2024-11-05',
    capabilities: { tools: {} },
    serverInfo: { name: 'channelops', version: '1.0.0' },
  });
}

function handleToolsList(id: unknown) {
  return rpcOk(id, { tools: TOOLS });
}

async function handleToolsCall(
  id: unknown,
  params: Record<string, unknown>,
  orgId: string,
  userId: string,
) {
  const name = params['name'] as string | undefined;
  const args = (params['arguments'] ?? {}) as Record<string, unknown>;

  try {
    let content: { content: { type: string; text: string }[] };

    switch (name) {
      case 'list_channels':
        content = await toolListChannels(orgId, args);
        break;
      case 'list_partners':
        content = await toolListPartners(orgId, args);
        break;
      case 'list_announcements':
        content = await toolListAnnouncements(orgId, args);
        break;
      case 'get_delivery_stats':
        content = await toolGetDeliveryStats(orgId, args);
        break;
      case 'create_announcement':
        content = await toolCreateAnnouncement(orgId, userId, args);
        break;
      case 'get_conversation_summary':
        content = await toolGetConversationSummary(orgId, args);
        break;
      case 'list_spaces':
        content = await toolListSpaces(orgId);
        break;
      case 'submit_for_approval':
        content = await toolSubmitForApproval(orgId, args);
        break;
      case 'check_ack_progress':
        content = await toolCheckAckProgress(orgId, args);
        break;
      default:
        return rpcErr(id, -32602, `Unknown tool: ${String(name)}`);
    }

    return rpcOk(id, content);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal error';
    return rpcErr(id, -32603, msg);
  }
}

// ── Main endpoint ─────────────────────────────────────────────────────────────

mcpRoute.post('/', async c => {
  const ctx = await resolveApiKey(c.req.header('authorization'));
  if (!ctx) {
    return c.json(rpcErr(null, -32000, 'Unauthorized: valid Bearer API key required'), 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await c.req.json() as Record<string, unknown>;
  } catch {
    return c.json(rpcErr(null, -32700, 'Parse error'), 400);
  }

  const id = body['id'] ?? null;
  const method = typeof body['method'] === 'string' ? body['method'] : '';
  const params = (body['params'] ?? {}) as Record<string, unknown>;

  let result: unknown;
  switch (method) {
    case 'initialize':
      result = handleInitialize(id);
      break;
    case 'tools/list':
      result = handleToolsList(id);
      break;
    case 'tools/call':
      result = await handleToolsCall(id, params, ctx.orgId, ctx.createdBy);
      break;
    default:
      result = rpcErr(id, -32601, `Method not found: ${method}`);
  }

  return c.json(result);
});
