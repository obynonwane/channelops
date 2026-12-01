import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const q = {
  spaces: { findFirst: vi.fn(), findMany: vi.fn() },
  spaceMembers: { findFirst: vi.fn(), findMany: vi.fn() },
  users: { findFirst: vi.fn(), findMany: vi.fn() },
  announcements: { findFirst: vi.fn() },
};
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: q, insert, update, delete: del }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));
vi.mock('../middleware/plan-limits.js', () => ({ checkSpaceLimit: vi.fn() }));

const { spacesRoute } = await import('../routes/spaces.js');
const app = new Hono().route('/api/spaces', spacesRoute);
const U = '99999999-9999-4999-8999-999999999999';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/spaces${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];

beforeEach(() => {
  vi.resetAllMocks();
  q.spaces.findFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1', status: 'active', name: 'Ops' });
});

describe('members', () => {
  it('lists members with their names, and 404s for a space outside the organisation', async () => {
    q.spaceMembers.findMany.mockResolvedValueOnce([{ userId: 'u-2', role: 'space_viewer', addedAt: 'x' }]);
    q.users.findMany.mockResolvedValueOnce([{ id: 'u-2', name: 'Sam', email: 'sam@example.com' }]);
    expect(await (await send('GET', '/s-1/members')).json()).toEqual({
      members: [{ userId: 'u-2', name: 'Sam', email: 'sam@example.com', role: 'space_viewer', addedAt: 'x' }],
    });
    q.spaces.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('GET', '/s-9/members')).status).toBe(404);
  });

  it('adds a member only for a user in the organisation who is not already in the space', async () => {
    q.spaces.findFirst.mockResolvedValue(undefined);
    expect((await send('POST', '/s-1/members', { userId: U, role: 'space_viewer' })).status).toBe(404);
    q.spaces.findFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1' });
    q.users.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/s-1/members', { userId: U, role: 'space_viewer' })).status).toBe(404);
    q.users.findFirst.mockResolvedValueOnce({ id: U });
    q.spaceMembers.findFirst.mockResolvedValueOnce({ userId: U });
    expect((await send('POST', '/s-1/members', { userId: U, role: 'space_viewer' })).status).toBe(409);
    expect(insert).not.toHaveBeenCalled();

    q.users.findFirst.mockResolvedValueOnce({ id: U });
    q.spaceMembers.findFirst.mockResolvedValueOnce(undefined);
    const { builder, calls } = chain([{ userId: U, role: 'space_operator' }]);
    insert.mockReturnValueOnce(builder);
    expect((await send('POST', '/s-1/members', { userId: U, role: 'space_operator' })).status).toBe(201);
    expect(valuesOf(calls)).toEqual({ spaceId: 's-1', userId: U, role: 'space_operator', addedBy: 'user-1' });
  });

  it('changes and removes a member, 404 when the member is not there', async () => {
    q.spaceMembers.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('PATCH', `/s-1/members/${U}`, { role: 'space_admin' })).status).toBe(404);
    q.spaceMembers.findFirst.mockResolvedValueOnce({ userId: U });
    const patched = chain([{ userId: U, role: 'space_admin' }]);
    update.mockReturnValueOnce(patched.builder);
    expect(await (await send('PATCH', `/s-1/members/${U}`, { role: 'space_admin' })).json()).toEqual({
      member: { userId: U, role: 'space_admin' },
    });
    expect(setOf(patched.calls)).toEqual({ role: 'space_admin' });

    q.spaceMembers.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('DELETE', `/s-1/members/${U}`)).status).toBe(404);
    q.spaceMembers.findFirst.mockResolvedValueOnce({ userId: U });
    del.mockReturnValueOnce(chain(undefined).builder);
    expect(await (await send('DELETE', `/s-1/members/${U}`)).json()).toEqual({ deleted: true });
  });
});

describe('approval settings', () => {
  it('returns the settings with the designated approvers parsed', async () => {
    q.spaces.findFirst.mockResolvedValueOnce({
      approvalMode: true,
      approvalQuorum: 2,
      approvalDesignated: JSON.stringify([U]),
    });
    expect(await (await send('GET', '/s-1/approval-settings')).json()).toEqual({
      approvalMode: true,
      quorum: 2,
      designated: [U],
    });
    q.spaces.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('GET', '/s-1/approval-settings')).status).toBe(404);
  });

  it('refuses an empty change, and saves quorum and designated approvers as stored', async () => {
    expect((await send('PATCH', '/s-1/approval-settings', {})).status).toBe(400);
    const { builder, calls } = chain([
      { approvalMode: true, approvalQuorum: 3, approvalDesignated: JSON.stringify([U]) },
    ]);
    update.mockReturnValueOnce(builder);
    const res = await send('PATCH', '/s-1/approval-settings', { quorum: 3, designated: [U] });
    expect(await res.json()).toEqual({ approvalMode: true, quorum: 3, designated: [U] });
    expect(setOf(calls)).toEqual({ approvalQuorum: 3, approvalDesignated: JSON.stringify([U]) });
  });
});

describe('archive and unarchive', () => {
  it('archives a space with who and when, but never the last active one or an archived one', async () => {
    q.spaces.findFirst.mockResolvedValueOnce({ id: 's-1', status: 'archived' });
    expect((await send('POST', '/s-1/archive')).status).toBe(400);
    q.spaces.findMany.mockResolvedValueOnce([{ id: 's-1' }]);
    expect((await send('POST', '/s-1/archive')).status).toBe(400);
    expect(update).not.toHaveBeenCalled();

    q.spaces.findMany.mockResolvedValueOnce([{ id: 's-1' }, { id: 's-2' }]);
    const { builder, calls } = chain([{ id: 's-1', status: 'archived' }]);
    update.mockReturnValueOnce(builder);
    expect((await send('POST', '/s-1/archive')).status).toBe(200);
    expect(setOf(calls)).toMatchObject({ status: 'archived', archivedBy: 'user-1', archivedAt: expect.any(Date) });
  });

  it('unarchives only an archived space', async () => {
    expect((await send('POST', '/s-1/unarchive')).status).toBe(400);
    q.spaces.findFirst.mockResolvedValueOnce({ id: 's-1', status: 'archived' });
    const { builder, calls } = chain([{ id: 's-1', status: 'active' }]);
    update.mockReturnValueOnce(builder);
    expect((await send('POST', '/s-1/unarchive')).status).toBe(200);
    expect(setOf(calls)).toEqual({ status: 'active', archivedAt: null, archivedBy: null });
  });
});

describe('cross-space send', () => {
  it('is for org owners and admins only', async () => {
    q.users.findFirst.mockResolvedValueOnce({ orgRole: null });
    expect((await send('POST', '/cross-space-send', { announcementId: A })).status).toBe(403);
    expect(q.announcements.findFirst).not.toHaveBeenCalled();
  });

  it('answers 404 for an announcement outside the organisation and 400 for one already sent', async () => {
    q.users.findFirst.mockResolvedValue({ orgRole: 'org_admin' });
    q.announcements.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/cross-space-send', { announcementId: A })).status).toBe(404);
    q.announcements.findFirst.mockResolvedValueOnce({ id: A, status: 'sent' });
    expect((await send('POST', '/cross-space-send', { announcementId: A })).status).toBe(400);
  });

  it('copies the draft into every other active space and keeps the original for its own', async () => {
    q.users.findFirst.mockResolvedValue({ orgRole: 'org_owner' });
    q.announcements.findFirst.mockResolvedValueOnce({
      id: A,
      status: 'draft',
      spaceId: 's-1',
      title: 'T',
      source: 'S',
      emailSubject: null,
    });
    q.spaces.findMany.mockResolvedValueOnce([
      { id: 's-1', name: 'Ops' },
      { id: 's-2', name: 'Sales' },
      { id: 's-3', name: 'Support' },
    ]);
    const copies: ReturnType<typeof chain>[] = [chain([{ id: 'copy-2' }]), chain([{ id: 'copy-3' }])];
    insert.mockReturnValueOnce(copies[0]!.builder).mockReturnValueOnce(copies[1]!.builder);
    const res = await send('POST', '/cross-space-send', { announcementId: A });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ spaceCount: 3, announcementIds: [A, 'copy-2', 'copy-3'] });
    expect(valuesOf(copies[0]!.calls)).toMatchObject({
      orgId: 'org-1',
      spaceId: 's-2',
      createdBy: 'user-1',
      status: 'draft',
      title: 'T',
    });
  });
});
