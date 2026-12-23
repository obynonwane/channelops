import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const ctx = { orgRole: null as string | null };
const q = {
  spaces: { findFirst: vi.fn(), findMany: vi.fn() },
  spaceMembers: { findFirst: vi.fn(), findMany: vi.fn() },
  users: { findFirst: vi.fn(), findMany: vi.fn() },
  orgEmailDomains: { findFirst: vi.fn() },
};
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const select = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: q, insert, update, delete: del, select }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string | null) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', ctx.orgRole);
    await next();
  },
}));

const { spacesRoute } = await import('../routes/spaces.js');
const app = new Hono().route('/api/spaces', spacesRoute);
const U = '99999999-9999-4999-8999-999999999999';
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/spaces${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];

/** Who is calling: their organisation role, and the role they hold in THIS space (undefined when they hold none). */
type Actor = { name: string; orgRole: string | null; spaceRole?: string };
const members: Actor[] = [
  { name: 'a member with no role in the space', orgRole: null },
  { name: 'a space viewer', orgRole: null, spaceRole: 'space_viewer' },
  { name: 'a space operator', orgRole: null, spaceRole: 'space_operator' },
  { name: 'a space drafter', orgRole: null, spaceRole: 'space_drafter' },
];
const spaceAdmin: Actor = { name: 'a space admin of this space', orgRole: null, spaceRole: 'space_admin' };
const orgAdmin: Actor = { name: 'an org admin', orgRole: 'org_admin' };
const orgOwner: Actor = { name: 'the org owner', orgRole: 'org_owner' };

function as(actor: Actor) {
  ctx.orgRole = actor.orgRole;
  q.spaceMembers.findFirst.mockImplementation(async () => (actor.spaceRole ? { role: actor.spaceRole } : undefined));
  q.spaceMembers.findMany.mockImplementation(async () => (actor.spaceRole ? [membership(actor.spaceRole, 's-1')] : []));
}

/** One row of the caller's memberships, shaped for both the membership list and the Spaces-with-roles list. */
const membership = (role: string, spaceId: string) => ({
  spaceId,
  role,
  space: { id: spaceId, orgId: 'org-1', status: 'active' },
});

beforeEach(() => {
  vi.resetAllMocks();
  q.spaces.findFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1', status: 'active', name: 'Ops', openToJoin: false });
  q.spaces.findMany.mockResolvedValue([{ id: 's-1' }, { id: 's-2' }]);
  q.users.findFirst.mockResolvedValue({ id: U });
  update.mockImplementation(() => chain([{ id: 's-1' }]).builder);
  insert.mockImplementation(() => chain([{ id: 'x' }]).builder);
  del.mockImplementation(() => chain(undefined).builder);
  select.mockImplementation(() => chain([{ n: 2 }]).builder);
});

const runCalls: [string, string, string, unknown?][] = [
  ['add a member', 'POST', '/s-1/members', { userId: U, role: 'space_operator' }],
];

const manageCalls: [string, string, string, unknown?][] = [
  ['rename the space', 'PATCH', '/s-1', { name: 'New name' }],
  ['open or close the space to joining', 'PATCH', '/s-1', { openToJoin: true }],
  ['change the email sender', 'PATCH', '/s-1/email-sender', { emailFromName: 'Ops' }],
  ['turn approvals on or off', 'PATCH', '/s-1', { approvalMode: true }],
  ['change the approval settings', 'PATCH', '/s-1/approval-settings', { quorum: 2 }],
  ["change a member's role", 'PATCH', `/s-1/members/${U}`, { role: 'space_admin' }],
  ['remove a member', 'DELETE', `/s-1/members/${U}`],
];

const operator = members.find((m) => m.spaceRole === 'space_operator')!;

describe('who may run a space (adding people)', () => {
  for (const [what, method, path, body] of runCalls) {
    for (const actor of members.filter((m) => m !== operator)) {
      it(`${actor.name} may NOT ${what}`, async () => {
        as(actor);
        expect((await send(method, path, body)).status).toBe(403);
        expect(update).not.toHaveBeenCalled();
        expect(insert).not.toHaveBeenCalled();
      });
    }
    for (const actor of [operator, spaceAdmin, orgAdmin, orgOwner]) {
      it(`${actor.name} may ${what}`, async () => {
        as(actor);
        expect((await send(method, path, body)).status).not.toBe(403);
      });
    }
  }
});

describe('who may manage a space (details, approvals, members, email sender)', () => {
  for (const [what, method, path, body] of manageCalls) {
    for (const actor of members) {
      it(`${actor.name} may NOT ${what}`, async () => {
        as(actor);
        const res = await send(method, path, body);
        expect(res.status).toBe(403);
        expect(update).not.toHaveBeenCalled();
        expect(insert).not.toHaveBeenCalled();
        expect(del).not.toHaveBeenCalled();
      });
    }
    for (const actor of [spaceAdmin, orgAdmin, orgOwner]) {
      it(`${actor.name} may ${what}`, async () => {
        as(actor);
        expect((await send(method, path, body)).status).not.toBe(403);
      });
    }
  }

  it('a space admin of a DIFFERENT space may not manage this one', async () => {
    ctx.orgRole = null;
    q.spaceMembers.findFirst.mockResolvedValue(undefined); // holds no membership in s-1
    expect((await send('PATCH', '/s-1/approval-settings', { quorum: 2 })).status).toBe(403);
    expect(q.spaceMembers.findFirst).toHaveBeenCalled();
  });

  it('saves the open flag and the approval switch when allowed', async () => {
    as(spaceAdmin);
    const opened = chain([{ id: 's-1', openToJoin: true }]);
    update.mockReturnValueOnce(opened.builder);
    await send('PATCH', '/s-1', { openToJoin: true, approvalMode: true });
    expect(setOf(opened.calls)).toEqual({ openToJoin: true, approvalMode: true });
  });
});

describe('who may archive or unarchive a space', () => {
  const archiveCalls: [string, string, string, unknown?][] = [
    ['archive it', 'POST', '/s-1/archive'],
    ['unarchive it', 'POST', '/s-1/unarchive'],
    ['archive it through the update call', 'PATCH', '/s-1', { status: 'archived' }],
  ];
  for (const [what, method, path, body] of archiveCalls) {
    for (const actor of [...members, spaceAdmin]) {
      it(`${actor.name} may NOT ${what}`, async () => {
        as(actor);
        expect((await send(method, path, body)).status).toBe(403);
        expect(update).not.toHaveBeenCalled();
      });
    }
    for (const actor of [orgAdmin, orgOwner]) {
      it(`${actor.name} may ${what}`, async () => {
        as(actor);
        expect((await send(method, path, body)).status).not.toBe(403);
      });
    }
  }
});

describe('archiving through the update call', () => {
  it('refuses to archive the last active space, like the archive endpoint', async () => {
    as(orgAdmin);
    select.mockImplementation(() => chain([{ n: 1 }]).builder);
    expect((await send('PATCH', '/s-1', { status: 'archived' })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('who may create a space', () => {
  it.each(members.filter((m) => m.spaceRole !== 'space_operator'))('$name may NOT', async (actor) => {
    as(actor);
    const res = await send('POST', '', { name: 'New' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe('You need to be able to send to create a Space.');
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([...members.filter((m) => m.spaceRole === 'space_operator'), spaceAdmin, orgAdmin, orgOwner])(
    '$name may',
    async (actor) => {
      as(actor);
      expect((await send('POST', '', { name: 'New' })).status).not.toBe(403);
    },
  );
});

describe('joining and leaving', () => {
  it('lets a member join only a space that is open, as a read-only viewer', async () => {
    as(members[0]!);
    expect((await send('POST', '/s-1/join')).status).toBe(403);
    expect(insert).not.toHaveBeenCalled();

    q.spaces.findFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1', status: 'active', openToJoin: true });
    const joined = chain(undefined);
    insert.mockReturnValueOnce(joined.builder);
    expect((await send('POST', '/s-1/join')).status).toBe(200);
    expect(valuesOf(joined.calls)).toEqual({
      spaceId: 's-1',
      userId: 'user-1',
      role: 'space_viewer',
      addedBy: 'user-1',
    });
  });

  it('answers ok, changing nothing, when a member of a closed space joins again', async () => {
    as(members[1]!); // a space viewer: already a member of s-1
    expect((await send('POST', '/s-1/join')).status).toBe(200);
    expect(insert).not.toHaveBeenCalled();
  });

  it('lets the org owner join any space, with full rights in it', async () => {
    as(orgOwner);
    const joined = chain(undefined);
    insert.mockReturnValueOnce(joined.builder);
    expect((await send('POST', '/s-1/join')).status).toBe(200);
    expect(valuesOf(joined.calls)).toMatchObject({ role: 'space_admin' });
  });

  it('does not let anyone join an archived or unknown space', async () => {
    as(orgOwner);
    q.spaces.findFirst.mockResolvedValue(undefined);
    expect((await send('POST', '/s-9/join')).status).toBe(404);
  });

  it('lets a member of two spaces leave one', async () => {
    as(members[1]!);
    expect((await send('POST', '/s-1/leave')).status).toBe(200);
    expect(del).toHaveBeenCalledTimes(1);
  });

  it('does not let a member leave their only space', async () => {
    as(members[1]!);
    select.mockImplementation(() => chain([{ n: 1 }]).builder);
    const res = await send('POST', '/s-1/leave');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe(
      'You need to be in at least one Space. Join another first.',
    );
    expect(del).not.toHaveBeenCalled();
  });
});
