import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { chain } from './helpers/db-chain.js';

const q = {
  partnerPortalTokens: { findFirst: vi.fn() },
  partners: { findFirst: vi.fn() },
  orgs: { findFirst: vi.fn() },
  channels: { findFirst: vi.fn(), findMany: vi.fn() },
  announcements: { findFirst: vi.fn() },
};
const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const execute = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: q, select, insert, update, delete: del, execute }) }));

const { portalRoute } = await import('../routes/portal.js');

const token = { id: 'tok-1', token: 'abc', orgId: 'org-1', partnerId: 'p-1' };
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const patch = (body: unknown) =>
  portalRoute.request('/abc/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  q.partnerPortalTokens.findFirst.mockResolvedValue(token);
  execute.mockResolvedValue(undefined);
});

// No portal route may set a session-level organisation: on a pooled connection it carries over to another request.
afterEach(() => {
  expect(execute).not.toHaveBeenCalled();
});

describe('GET /api/portal/:token', () => {
  it('404s for an unknown link, or when the partner is gone', async () => {
    q.partnerPortalTokens.findFirst.mockResolvedValueOnce(undefined);
    expect((await portalRoute.request('/nope')).status).toBe(404);
    update.mockReturnValueOnce(chain(undefined).builder);
    q.partners.findFirst.mockResolvedValueOnce(undefined);
    expect((await portalRoute.request('/abc')).status).toBe(404);
  });

  it('shows the organisation, the partner, their channels with pauses, and recently sent announcements', async () => {
    const touch = chain(undefined);
    update.mockReturnValueOnce(touch.builder);
    q.partners.findFirst.mockResolvedValueOnce({
      id: 'p-1',
      name: 'Acme',
      preferredLanguage: null,
      preferredChannelId: 'ch-1',
    });
    q.orgs.findFirst.mockResolvedValueOnce({ name: 'Org', displayName: 'Org Display', logoUrl: 'https://l/x.png' });
    q.channels.findMany.mockResolvedValueOnce([
      { id: 'ch-1', platform: 'slack', name: '#ops' },
      { id: 'ch-2', platform: 'email', name: 'ops@x.com' },
    ]);
    select
      .mockReturnValueOnce(chain([{ channelId: 'ch-2', pausedAt: new Date('2026-01-02T00:00:00Z') }]).builder)
      .mockReturnValueOnce(
        chain([
          { announcementId: 'a-1', channelId: 'ch-1', sentAt: new Date('2026-01-03T00:00:00Z'), status: 'sent' },
          { announcementId: 'a-1', channelId: 'ch-2', sentAt: new Date('2026-01-03T00:00:00Z'), status: 'sent' },
        ]).builder,
      );
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1', title: 'Maintenance', status: 'sent' });

    const body = await (await portalRoute.request('/abc')).json();
    expect(body).toEqual({
      org: { name: 'Org Display', logoUrl: 'https://l/x.png' },
      partner: { name: 'Acme', preferredLanguage: 'en', preferredChannelId: 'ch-1' },
      channels: [
        { id: 'ch-1', platform: 'slack', name: '#ops', pausedAt: null },
        { id: 'ch-2', platform: 'email', name: 'ops@x.com', pausedAt: '2026-01-02T00:00:00.000Z' },
      ],
      announcements: [{ id: 'a-1', title: 'Maintenance', sentAt: '2026-01-03T00:00:00.000Z', status: 'sent' }],
    });
    expect(setOf(touch.calls)).toMatchObject({ lastAccessedAt: expect.any(Date) });
  });

  it('shows no announcements and does not query deliveries when the partner has no channels', async () => {
    update.mockReturnValueOnce(chain(undefined).builder);
    q.partners.findFirst.mockResolvedValueOnce({ id: 'p-1', name: 'Acme' });
    q.orgs.findFirst.mockResolvedValueOnce(undefined);
    q.channels.findMany.mockResolvedValueOnce([]);
    const body = (await (await portalRoute.request('/abc')).json()) as {
      org: { name: string };
      announcements: unknown[];
    };
    expect(body.org.name).toBe('Your partner');
    expect(body.announcements).toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });
});

describe('POST /api/portal/:token/ack/:announcementId', () => {
  it("marks the announcement acknowledged on each of the partner's channels only", async () => {
    q.announcements.findFirst.mockResolvedValueOnce({ id: 'a-1' });
    q.channels.findMany.mockResolvedValueOnce([{ id: 'ch-1' }, { id: 'ch-2' }]);
    const a = chain(undefined);
    const b = chain(undefined);
    update.mockReturnValueOnce(a.builder).mockReturnValueOnce(b.builder);
    expect((await portalRoute.request('/abc/ack/a-1', { method: 'POST' })).status).toBe(200);
    expect(update).toHaveBeenCalledTimes(2);
    expect(setOf(a.calls)).toEqual({ status: 'acked' });
  });

  it("refuses an announcement that is not in the token's organisation, changing nothing", async () => {
    q.announcements.findFirst.mockResolvedValueOnce(undefined);
    expect((await portalRoute.request('/abc/ack/a-9', { method: 'POST' })).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it('404s for an unknown link', async () => {
    q.partnerPortalTokens.findFirst.mockResolvedValueOnce(undefined);
    expect((await portalRoute.request('/nope/ack/a-1', { method: 'POST' })).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/portal/:token/preferences', () => {
  it('404s for an unknown link and 400s for a body that is not JSON', async () => {
    q.partnerPortalTokens.findFirst.mockResolvedValueOnce(undefined);
    expect((await patch({ preferredLanguage: 'fr' })).status).toBe(404);
    expect((await patch('not json')).status).toBe(400);
  });

  it('pauses and unpauses only a channel that belongs to this partner', async () => {
    q.channels.findFirst.mockResolvedValueOnce({ id: 'ch-9', partnerId: 'someone-else' });
    expect((await patch({ pauseChannelId: 'ch-9' })).status).toBe(400);
    q.channels.findFirst.mockResolvedValueOnce(undefined);
    expect((await patch({ unpauseChannelId: 'ch-9' })).status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();

    q.channels.findFirst.mockResolvedValueOnce({ id: 'ch-1', partnerId: 'p-1' });
    const added = chain(undefined);
    insert.mockReturnValueOnce(added.builder);
    expect((await patch({ pauseChannelId: 'ch-1' })).status).toBe(200);
    expect(added.calls.find(([m]) => m === 'values')?.[1][0]).toEqual({ partnerId: 'p-1', channelId: 'ch-1' });
    expect(added.calls.some(([m]) => m === 'onConflictDoNothing')).toBe(true);

    q.channels.findFirst.mockResolvedValueOnce({ id: 'ch-1', partnerId: 'p-1' });
    del.mockReturnValueOnce(chain(undefined).builder);
    expect((await patch({ unpauseChannelId: 'ch-1' })).status).toBe(200);
  });

  it('saves the language and a preferred channel of their own, and refuses a foreign channel or an empty change', async () => {
    expect((await patch({})).status).toBe(400);
    q.channels.findFirst.mockResolvedValueOnce({ id: 'ch-9', partnerId: 'someone-else' });
    expect((await patch({ preferredChannelId: 'ch-9' })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();

    q.channels.findFirst.mockResolvedValueOnce({ id: 'ch-1', partnerId: 'p-1' });
    const saved = chain(undefined);
    update.mockReturnValueOnce(saved.builder);
    expect((await patch({ preferredLanguage: 'fr', preferredChannelId: 'ch-1' })).status).toBe(200);
    expect(setOf(saved.calls)).toEqual({ preferredLanguage: 'fr', preferredChannelId: 'ch-1' });
  });
});
