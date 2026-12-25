import { Hono } from 'hono';
import { createHash } from 'crypto';
import { getDb } from '../database.js';
import { getAnnouncement } from '../repositories/announcements.js';
import { getSpace } from '../repositories/spaces.js';
import { findApiKeyByHashAcrossOrgs, touchApiKey } from '../repositories/api-keys.js';
import {
  countConversationsByStatus,
  countDeliveriesByStatus,
  createDraftAnnouncement,
  listAckStatuses,
  listAnnouncementSummaries,
  listChannelSummaries,
  listSpaceSummaries,
  markAnnouncementPendingApproval,
  searchPartnerSummaries,
} from '../repositories/workspace-summaries.js';

export const mcpRoute = new Hono();

// ── Auth: Bearer token → resolve orgId ──────────────────────────────────────

type McpContext = { orgId: string; createdBy: string; scopes: string[] };

async function resolveApiKey(authHeader: string | undefined): Promise<McpContext | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;

  const keyHash = createHash('sha256').update(raw).digest('hex');
  const db = getDb();
  const row = await findApiKeyByHashAcrossOrgs(db, keyHash);
  if (!row) return null;

  // Update lastUsedAt asynchronously (fire-and-forget)
  void touchApiKey(db, row.orgId, row.id);

  return { orgId: row.orgId, createdBy: row.createdBy, scopes: row.scopes };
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

/** The API key scope each tool needs (the scopes offered when a key is created in Settings). */
const TOOL_SCOPE: Record<string, string> = {
  list_announcements: 'read:announcements',
  get_delivery_stats: 'read:announcements',
  check_ack_progress: 'read:announcements',
  get_conversation_summary: 'read:announcements',
  list_channels: 'read:channels',
  list_partners: 'read:channels',
  list_spaces: 'read:channels',
  create_announcement: 'write:announcements',
  submit_for_approval: 'write:announcements',
};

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
        status: {
          type: 'string',
          description: 'Filter by status: draft|pending_approval|scheduled|sent|failed|cancelled',
        },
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
    description:
      'Get a summary of monitored partner conversations. This key reads the whole organisation; pass spaceId to count one Space.',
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
  const rows = await listChannelSummaries(db, orgId, 200);

  return textContent(JSON.stringify({ channels: rows }, null, 2));
}

async function toolListPartners(orgId: string, args: Record<string, unknown>) {
  const db = getDb();
  const limit = Math.min(Number(args['limit'] ?? 50), 100);
  const search = typeof args['search'] === 'string' ? args['search'] : undefined;

  const rows = await searchPartnerSummaries(db, orgId, search, limit);

  return textContent(JSON.stringify({ partners: rows, count: rows.length }, null, 2));
}

async function toolListAnnouncements(orgId: string, args: Record<string, unknown>) {
  const db = getDb();
  const limit = Math.min(Number(args['limit'] ?? 20), 30);
  const status = typeof args['status'] === 'string' ? args['status'] : undefined;

  const rows = await listAnnouncementSummaries(db, orgId, status, limit);

  return textContent(JSON.stringify({ announcements: rows, count: rows.length }, null, 2));
}

async function toolGetDeliveryStats(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();

  // Verify announcement belongs to org
  const ann = await getAnnouncement(db, announcementId, orgId);
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));

  const stats = await countDeliveriesByStatus(db, announcementId);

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
  const space = await getSpace(db, spaceId, orgId);
  if (!space) return textContent(JSON.stringify({ error: 'Space not found' }));
  const created = await createDraftAnnouncement(db, {
    orgId,
    spaceId,
    title: subject,
    source: body,
    createdBy: userId,
  });

  if (!created) return textContent(JSON.stringify({ error: 'Failed to create announcement' }));

  return textContent(JSON.stringify({ id: created.id, status: 'draft', createdAt: created.createdAt }, null, 2));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function toolGetConversationSummary(orgId: string, args: Record<string, unknown>) {
  const db = getDb();

  const asked = args['spaceId'];
  if (asked !== undefined && (typeof asked !== 'string' || !UUID.test(asked))) {
    return textContent(JSON.stringify({ error: 'Space not found' }));
  }
  const spaceId = asked ?? null;
  if (spaceId && !(await getSpace(db, spaceId, orgId)))
    return textContent(JSON.stringify({ error: 'Space not found' }));
  const stats = await countConversationsByStatus(db, orgId, spaceId ? { spaceIds: [spaceId] } : null);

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
  const rows = await listSpaceSummaries(db, orgId, 50);
  return textContent(JSON.stringify({ spaces: rows, count: rows.length }, null, 2));
}

async function toolSubmitForApproval(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();
  const ann = await getAnnouncement(db, announcementId, orgId);
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));
  if (ann.status !== 'draft')
    return textContent(JSON.stringify({ error: `Cannot submit: announcement is already "${ann.status}"` }));

  await markAnnouncementPendingApproval(db, orgId, announcementId);

  return textContent(JSON.stringify({ ok: true, announcementId, status: 'pending_approval' }, null, 2));
}

async function toolCheckAckProgress(orgId: string, args: Record<string, unknown>) {
  const announcementId = typeof args['announcementId'] === 'string' ? args['announcementId'] : null;
  if (!announcementId) return textContent(JSON.stringify({ error: 'announcementId is required' }));

  const db = getDb();
  const ann = await getAnnouncement(db, announcementId, orgId);
  if (!ann) return textContent(JSON.stringify({ error: 'Announcement not found' }));

  const acks = await listAckStatuses(db, announcementId);

  const total = acks.length;
  const confirmed = acks.filter((a) => a.status === 'acknowledged').length;
  const extended = acks.filter((a) => a.status === 'extended').length;
  const pending = total - confirmed - extended;
  const rate = total > 0 ? Math.round((confirmed / total) * 100) : 0;

  return textContent(
    JSON.stringify(
      { announcementId, title: ann.title, total, confirmed, extended, pending, confirmationRate: `${rate}%` },
      null,
      2,
    ),
  );
}

// ── MCP method handlers ───────────────────────────────────────────────────────

function handleInitialize(id: unknown) {
  return rpcOk(id, {
    protocolVersion: '2024-11-05',
    capabilities: { tools: {} },
    serverInfo: { name: 'channelops', version: '1.0.0' },
  });
}

function handleToolsList(id: unknown, scopes: string[]) {
  return rpcOk(id, { tools: TOOLS.filter((t) => scopes.includes(TOOL_SCOPE[t.name] ?? '')) });
}

async function handleToolsCall(id: unknown, params: Record<string, unknown>, ctx: McpContext) {
  const { orgId, createdBy: userId } = ctx;
  const name = params['name'] as string | undefined;
  const args = (params['arguments'] ?? {}) as Record<string, unknown>;

  const needed = name ? TOOL_SCOPE[name] : undefined;
  if (needed && !ctx.scopes.includes(needed)) {
    return rpcErr(id, -32001, `This API key does not have the "${needed}" scope needed for ${String(name)}`);
  }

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

mcpRoute.post('/', async (c) => {
  const ctx = await resolveApiKey(c.req.header('authorization'));
  if (!ctx) {
    return c.json(rpcErr(null, -32000, 'Unauthorized: valid Bearer API key required'), 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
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
      result = handleToolsList(id, ctx.scopes);
      break;
    case 'tools/call':
      result = await handleToolsCall(id, params, ctx);
      break;
    default:
      result = rpcErr(id, -32601, `Method not found: ${method}`);
  }

  return c.json(result);
});
