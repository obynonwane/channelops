import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const orgFindFirst = vi.fn();
const annFindFirst = vi.fn();
const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: { orgs: { findFirst: orgFindFirst }, announcements: { findFirst: annFindFirst } },
    select,
    insert,
    update,
  }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  },
}));

const { archiveRoute, archiveAnnouncement } = await import('../routes/archive.js');
const app = new Hono().route('/api/archive', archiveRoute);
const patch = (body: unknown) =>
  app.request('/api/archive/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => vi.clearAllMocks());

describe('archive settings', () => {
  it('404s without an organisation and defaults retention to 7 years', async () => {
    orgFindFirst.mockResolvedValueOnce(undefined);
    expect((await app.request('/api/archive/settings')).status).toBe(404);
    orgFindFirst.mockResolvedValueOnce({
      archiveEnabled: true,
      archiveRetentionYears: null,
      archiveS3Bucket: null,
      archiveS3Prefix: null,
    });
    expect(await (await app.request('/api/archive/settings')).json()).toEqual({
      enabled: true,
      retentionYears: 7,
      s3Bucket: null,
      s3Prefix: null,
    });
  });

  it('refuses a change on a plan without the archive, changing nothing', async () => {
    orgFindFirst.mockResolvedValueOnce({ plan: 'pro' });
    expect((await patch({ enabled: true })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('saves only the fields sent on a plan that has it', async () => {
    orgFindFirst.mockResolvedValueOnce({ plan: 'scale' });
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await patch({ enabled: true, s3Bucket: null })).status).toBe(200);
    expect(calls.find(([m]) => m === 'set')?.[1][0]).toEqual({ archiveEnabled: true, archiveS3Bucket: null });
  });
});

describe('archive entries', () => {
  it('lists with a default page of 50 and caps the page at 200', async () => {
    const first = chain([{ id: 'e-1' }]);
    select.mockReturnValueOnce(first.builder);
    const res = await (await app.request('/api/archive')).json();
    expect(res).toEqual({ archive: [{ id: 'e-1' }], limit: 50, offset: 0 });
    select.mockReturnValueOnce(chain([]).builder);
    expect(((await (await app.request('/api/archive?limit=999&offset=10')).json()) as { limit: number }).limit).toBe(
      200,
    );
  });

  it('returns one entry or 404', async () => {
    select.mockReturnValueOnce(chain([{ id: 'e-1' }]).builder);
    expect(await (await app.request('/api/archive/a-1')).json()).toEqual({ entry: { id: 'e-1' } });
    select.mockReturnValueOnce(chain([]).builder);
    expect((await app.request('/api/archive/a-2')).status).toBe(404);
  });
});

describe('archiveAnnouncement', () => {
  it('does nothing when the archive is off or the announcement is missing', async () => {
    orgFindFirst.mockResolvedValueOnce({ archiveEnabled: false });
    await archiveAnnouncement('org-1', 'a-1');
    orgFindFirst.mockResolvedValueOnce({ archiveEnabled: true });
    annFindFirst.mockResolvedValueOnce(undefined);
    await archiveAnnouncement('org-1', 'a-1');
    expect(insert).not.toHaveBeenCalled();
  });

  it('stores the announcement with a hash of its content', async () => {
    orgFindFirst.mockResolvedValueOnce({ archiveEnabled: true });
    annFindFirst.mockResolvedValueOnce({
      id: 'a-1',
      orgId: 'org-1',
      spaceId: 's-1',
      title: 'T',
      source: 'S',
      status: 'sent',
      sendAt: null,
      createdAt: new Date('2026-01-01'),
    });
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    await archiveAnnouncement('org-1', 'a-1');
    const values = calls.find(([m]) => m === 'values')?.[1][0] as {
      orgId: string;
      announcementId: string;
      payload: unknown;
      tamperHash: string;
      s3Key: null;
    };
    expect(values).toMatchObject({ orgId: 'org-1', announcementId: 'a-1', s3Key: null });
    expect(values.tamperHash).toBe(createHash('sha256').update(JSON.stringify(values.payload)).digest('hex'));
  });
});
