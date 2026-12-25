import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { chain } from './helpers/db-chain.js';

const q = {
  apiKeys: { findFirst: vi.fn() },
  users: { findFirst: vi.fn() },
  announcements: { findFirst: vi.fn() },
  spaces: { findFirst: vi.fn() },
};
const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();

const eqSpy = vi.hoisted(() => vi.fn());
vi.mock('drizzle-orm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('drizzle-orm')>();
  return {
    ...actual,
    eq: (...args: Parameters<typeof actual.eq>) => {
      eqSpy(...args.slice(1));
      return actual.eq(...args);
    },
  };
});
vi.mock('../database.js', () => ({ getDb: () => ({ query: q, select, insert, update }) }));

const { mcpRoute } = await import('../routes/mcp.js');

const KEY = 'co_secret';
const ALL_SCOPES = ['read:announcements', 'write:announcements', 'read:channels'];
const rpc = (body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${KEY}` }) =>
  mcpRoute.request('/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
async function tool(name: string, args: Record<string, unknown> = {}) {
  const res = await rpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } });
  const body = (await res.json()) as {
    result?: { content: { text: string }[] };
    error?: { code: number; message: string };
  };
  return { body, data: body.result ? (JSON.parse(body.result.content[0]!.text) as Record<string, unknown>) : null };
}
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];

beforeEach(() => {
  vi.resetAllMocks();
  q.apiKeys.findFirst.mockResolvedValue({ id: 'k-1', orgId: 'org-1', createdBy: 'user-1', scopes: ALL_SCOPES });
  q.spaces.findFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1' });
  update.mockImplementation(() => chain(undefined).builder);
  q.users.findFirst.mockResolvedValue({ id: 'user-1' });
});

describe('authentication', () => {
  it('turns away a key whose creator has been removed from the team', async () => {
    q.users.findFirst.mockResolvedValue(undefined);
    expect((await rpc({ method: 'initialize' })).status).toBe(401);
  });

  it('needs a Bearer API key that exists', async () => {
    expect((await rpc({ method: 'initialize' }, {})).status).toBe(401);
    expect((await rpc({ method: 'initialize' }, { Authorization: 'Bearer ' })).status).toBe(401);
    q.apiKeys.findFirst.mockResolvedValueOnce(undefined);
    expect((await rpc({ method: 'initialize' })).status).toBe(401);
  });

  it('looks the key up by its hash and records when it was last used', async () => {
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await rpc({ id: 1, method: 'initialize' })).status).toBe(200);
    expect(q.apiKeys.findFirst).toHaveBeenCalledTimes(1);
    const hash = createHash('sha256').update(KEY).digest('hex');
    expect(eqSpy).toHaveBeenCalledWith(hash);
    expect(setOf(calls)).toMatchObject({ lastUsedAt: expect.any(Date) });
  });
});

describe('protocol', () => {
  it('answers initialize and tools/list, and rejects an unknown method or a body that is not JSON', async () => {
    expect(
      ((await (await rpc({ id: 1, method: 'initialize' })).json()) as { result: { serverInfo: { name: string } } })
        .result.serverInfo.name,
    ).toBe('channelops');
    const list = (await (await rpc({ id: 2, method: 'tools/list' })).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(list.result.tools.map((t) => t.name)).toEqual([
      'list_channels',
      'list_partners',
      'list_announcements',
      'get_delivery_stats',
      'create_announcement',
      'get_conversation_summary',
      'list_spaces',
      'submit_for_approval',
      'check_ack_progress',
    ]);
    expect(((await (await rpc({ id: 3, method: 'nope' })).json()) as { error: { code: number } }).error.code).toBe(
      -32601,
    );
    const bad = await mcpRoute.request('/', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}` },
      body: 'not json',
    });
    expect(bad.status).toBe(400);
  });

  it('reports an unknown tool, and a failing tool as an internal error', async () => {
    expect((await tool('nope')).body.error?.code).toBe(-32602);
    select.mockImplementationOnce(() => {
      throw new Error('db down');
    });
    expect((await tool('list_channels')).body.error).toEqual({ code: -32603, message: 'db down' });
  });
});

describe('read tools', () => {
  it('lists channels, partners, announcements, spaces', async () => {
    select.mockReturnValueOnce(chain([{ id: 'c-1', name: '#ops' }]).builder);
    expect((await tool('list_channels')).data).toEqual({ channels: [{ id: 'c-1', name: '#ops' }] });
    select.mockReturnValueOnce(chain([{ id: 'p-1' }]).builder);
    expect((await tool('list_partners', { search: 'ac', limit: 500 })).data).toEqual({
      partners: [{ id: 'p-1' }],
      count: 1,
    });
    select.mockReturnValueOnce(chain([{ id: 'a-1' }]).builder);
    expect((await tool('list_announcements', { status: 'sent' })).data).toEqual({
      announcements: [{ id: 'a-1' }],
      count: 1,
    });
    select.mockReturnValueOnce(chain([{ id: 's-1' }]).builder);
    expect((await tool('list_spaces')).data).toEqual({ spaces: [{ id: 's-1' }], count: 1 });
  });

  it('caps the page size of partners at 100 and announcements at 30', async () => {
    const partners = chain([]);
    const announcements = chain([]);
    select.mockReturnValueOnce(partners.builder).mockReturnValueOnce(announcements.builder);
    await tool('list_partners', { limit: 500 });
    await tool('list_announcements', { limit: 500 });
    expect(partners.calls.find(([m]) => m === 'limit')?.[1][0]).toBe(100);
    expect(announcements.calls.find(([m]) => m === 'limit')?.[1][0]).toBe(30);
  });

  it('summarises delivery per status for an announcement of the organisation', async () => {
    expect((await tool('get_delivery_stats')).data).toEqual({ error: 'announcementId is required' });
    q.announcements.findFirst.mockResolvedValueOnce(undefined);
    expect((await tool('get_delivery_stats', { announcementId: 'a-1' })).data).toEqual({
      error: 'Announcement not found',
    });
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1', title: 'T' });
    select.mockReturnValueOnce(
      chain([
        { status: 'sent', count: 3 },
        { status: 'failed', count: 1 },
      ]).builder,
    );
    expect((await tool('get_delivery_stats', { announcementId: 'a-1' })).data).toEqual({
      announcementId: 'a-1',
      title: 'T',
      total: 4,
      byStatus: { sent: 3, failed: 1 },
    });
  });

  it('summarises conversations and acknowledgements', async () => {
    select.mockReturnValueOnce(
      chain([
        { status: 'pending', count: 2 },
        { status: 'resolved', count: 5 },
      ]).builder,
    );
    expect((await tool('get_conversation_summary')).data).toEqual({ total: 7, byStatus: { pending: 2, resolved: 5 } });
    for (const bad of ['not-a-uuid', 123, '']) {
      expect((await tool('get_conversation_summary', { spaceId: bad })).data).toEqual({ error: 'Space not found' });
    }
    q.spaces.findFirst.mockResolvedValueOnce(undefined);
    expect((await tool('get_conversation_summary', { spaceId: '12121212-1212-4212-8212-121212121212' })).data).toEqual({
      error: 'Space not found',
    });
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1', title: 'T' });
    select.mockReturnValueOnce(
      chain([{ status: 'acknowledged' }, { status: 'extended' }, { status: 'pending' }, { status: 'acknowledged' }])
        .builder,
    );
    expect((await tool('check_ack_progress', { announcementId: 'a-1' })).data).toEqual({
      announcementId: 'a-1',
      title: 'T',
      total: 4,
      confirmed: 2,
      extended: 1,
      pending: 1,
      confirmationRate: '50%',
    });
  });
});

describe('write tools', () => {
  it("creates a draft for the key's owner, and refuses missing fields", async () => {
    expect((await tool('create_announcement', { subject: 'S' })).data).toEqual({
      error: 'subject, body, and spaceId are required',
    });
    expect(insert).not.toHaveBeenCalled();
    const { builder, calls } = chain([{ id: 'a-9', createdAt: '2026-01-01' }]);
    insert.mockReturnValueOnce(builder);
    expect((await tool('create_announcement', { subject: ' Hi ', body: ' Body ', spaceId: 's-1' })).data).toEqual({
      id: 'a-9',
      status: 'draft',
      createdAt: '2026-01-01',
    });
    expect(valuesOf(calls)).toEqual({
      orgId: 'org-1',
      spaceId: 's-1',
      title: 'Hi',
      source: 'Body',
      status: 'draft',
      createdBy: 'user-1',
    });
  });

  it("refuses a space that is not in the key's organisation, creating nothing", async () => {
    q.spaces.findFirst.mockResolvedValueOnce(undefined);
    expect((await tool('create_announcement', { subject: 'S', body: 'B', spaceId: 's-other' })).data).toEqual({
      error: 'Space not found',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('submits only a draft that belongs to the organisation for approval', async () => {
    expect((await tool('submit_for_approval')).data).toEqual({ error: 'announcementId is required' });
    q.announcements.findFirst.mockResolvedValueOnce(undefined);
    expect((await tool('submit_for_approval', { announcementId: 'a-1' })).data).toEqual({
      error: 'Announcement not found',
    });
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1', status: 'sent' });
    expect((await tool('submit_for_approval', { announcementId: 'a-1' })).data).toEqual({
      error: 'Cannot submit: announcement is already "sent"',
    });
  });

  it('moves a draft to pending approval', async () => {
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1', status: 'draft' });
    const { builder, calls } = chain(undefined);
    update.mockReset();
    update.mockReturnValueOnce(chain(undefined).builder).mockReturnValueOnce(builder);
    expect((await tool('submit_for_approval', { announcementId: 'a-1' })).data).toEqual({
      ok: true,
      announcementId: 'a-1',
      status: 'pending_approval',
    });
    expect(setOf(calls)).toEqual({ status: 'pending_approval' });
  });
});

describe('API key scopes', () => {
  const keyWith = (...scopes: string[]) =>
    q.apiKeys.findFirst.mockResolvedValue({ id: 'k-1', orgId: 'org-1', createdBy: 'user-1', scopes });

  it('refuses the write tools to a read-only key, without touching the database', async () => {
    keyWith('read:announcements', 'read:channels');
    const created = await tool('create_announcement', { spaceId: 's-1', title: 't', source: 's' });
    expect(created.body.error?.message).toContain('write:announcements');
    const submitted = await tool('submit_for_approval', { announcementId: 'a-1' });
    expect(submitted.body.error?.message).toContain('write:announcements');
    expect(insert).not.toHaveBeenCalled();
  });

  it('refuses a read tool whose scope the key lacks, and allows it when granted', async () => {
    keyWith('write:announcements');
    expect((await tool('list_channels')).body.error?.message).toContain('read:channels');
    expect((await tool('list_announcements')).body.error?.message).toContain('read:announcements');
    keyWith('read:channels');
    select.mockReturnValueOnce(chain([]).builder);
    expect((await tool('list_channels')).body.error).toBeUndefined();
  });

  it('refuses everything to a key with no matching scope', async () => {
    keyWith('read:reminders');
    expect((await tool('list_spaces')).body.error?.message).toContain('read:channels');
  });

  it('lists only the tools the key may call', async () => {
    keyWith('read:channels');
    const res = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const names = ((await res.json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    expect(names.sort()).toEqual(['list_channels', 'list_partners', 'list_spaces']);
  });
});
