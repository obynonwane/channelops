import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

type Table = { findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> };
const tables: Record<string, Table> = {};
const q = new Proxy(tables, {
  get: (t, key: string) => (t[key] ??= { findFirst: vi.fn(), findMany: vi.fn() }),
}) as unknown as Record<string, Table>;
const noop = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: q, insert: noop, update: noop, delete: noop }) }));

const caller = { orgRole: null as string | null, spaceRole: undefined as string | undefined };
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', caller.orgRole);
    await next();
  },
}));

const { spacesRoute } = await import('../routes/spaces.js');
const { spaceJoinRequestsRoute } = await import('../routes/space-join-requests.js');
const app = new Hono().route('/api/spaces', spaceJoinRequestsRoute).route('/api/spaces', spacesRoute);

const SPACE = '11111111-1111-4111-8111-111111111111';
const USER = '99999999-9999-4999-8999-999999999999';
const REQUEST = '22222222-2222-4222-8222-222222222222';

let lastPath = '';
const call = (method: string, path: string, body?: unknown) => {
  lastPath = path;
  return app.request(`/api/spaces${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
};

function as(orgRole: string | null, spaceRole?: string) {
  caller.orgRole = orgRole;
  caller.spaceRole = spaceRole;
  q['spaceMembers']!.findFirst.mockResolvedValue(
    spaceRole ? { spaceId: SPACE, userId: 'user-1', role: spaceRole } : undefined,
  );
}

const ROLES = {
  owner: ['org_owner', undefined],
  orgAdmin: ['org_admin', undefined],
  spaceAdmin: [null, 'space_admin'],
  operator: [null, 'space_operator'],
  drafter: [null, 'space_drafter'],
  viewer: [null, 'space_viewer'],
  otherSpace: [null, undefined],
} as const;
type Who = keyof typeof ROLES;
const become = (who: Who) => as(ROLES[who][0], ROLES[who][1]);

const runners: Who[] = ['owner', 'orgAdmin', 'spaceAdmin', 'operator'];
const notRunners: Who[] = ['drafter', 'viewer', 'otherSpace'];
const managers: Who[] = ['owner', 'orgAdmin', 'spaceAdmin'];
const notManagers: Who[] = ['operator', 'drafter', 'viewer', 'otherSpace'];

beforeEach(() => {
  vi.resetAllMocks();
  q['spaces']!.findFirst.mockResolvedValue({ id: SPACE, orgId: 'org-1', status: 'active', name: 'Ops' });
});

const JOIN_REQUEST_PATH = /join-requests/;
const guardRefusal = async (res: Response): Promise<boolean> => {
  if (res.status === 403) return true;
  if (res.status !== 404 || !JOIN_REQUEST_PATH.test(lastPath)) return false;
  return ((await res.json()) as { error?: string }).error === 'Space not found';
};

describe('what a Space Operator may do in their Space', () => {
  const runnerRoutes: Array<[string, () => Response | Promise<Response>]> = [
    ['change details', () => call('PATCH', `/${SPACE}`, { name: 'New name', openToJoin: true })],
    ['change the email sender', () => call('PATCH', `/${SPACE}/email-sender`, { emailFromAddress: '' })],
    ['list people who could be added', () => call('GET', `/${SPACE}/member-candidates`)],
    ['add a Viewer', () => call('POST', `/${SPACE}/members`, { userId: USER, role: 'space_viewer' })],
    ['add an Operator', () => call('POST', `/${SPACE}/members`, { userId: USER, role: 'space_operator' })],
    ['see requests to join', () => call('GET', `/${SPACE}/join-requests`)],
    [
      'approve a request as a Viewer',
      () => call('POST', `/${SPACE}/join-requests/${REQUEST}/approve`, { role: 'space_viewer' }),
    ],
    ['decline a request', () => call('POST', `/${SPACE}/join-requests/${REQUEST}/decline`)],
  ];

  for (const [what, run] of runnerRoutes) {
    it.each(runners)(`${what}: %s is let through`, async (who) => {
      become(who);
      expect(await guardRefusal(await run())).toBe(false);
    });
    it.each(notRunners)(`${what}: %s is refused`, async (who) => {
      become(who);
      expect(await guardRefusal(await run())).toBe(true);
    });
  }
});

describe('what only a Space Admin and above may do', () => {
  const managerRoutes: Array<[string, () => Response | Promise<Response>]> = [
    ['change a person role', () => call('PATCH', `/${SPACE}/members/${USER}`, { role: 'space_viewer' })],
    ['remove a person', () => call('DELETE', `/${SPACE}/members/${USER}`)],
    ['change approval settings', () => call('PATCH', `/${SPACE}/approval-settings`, { approvalMode: true })],
    ['turn approval on in the details', () => call('PATCH', `/${SPACE}`, { approvalMode: true })],
    ['make someone a Space Admin', () => call('POST', `/${SPACE}/members`, { userId: USER, role: 'space_admin' })],
    [
      'approve a request as a Space Admin',
      () => call('POST', `/${SPACE}/join-requests/${REQUEST}/approve`, { role: 'space_admin' }),
    ],
  ];

  for (const [what, run] of managerRoutes) {
    it.each(managers)(`${what}: %s is let through`, async (who) => {
      become(who);
      expect(await guardRefusal(await run())).toBe(false);
    });
    it.each(notManagers)(`${what}: %s is refused`, async (who) => {
      become(who);
      expect(await guardRefusal(await run())).toBe(true);
    });
  }

  it('does not apply the rest of a change that tried to turn approval on', async () => {
    become('operator');
    const res = await call('PATCH', `/${SPACE}`, { name: 'Sneaky', approvalMode: true });
    expect(res.status).toBe(403);
    expect(noop).not.toHaveBeenCalled();
  });

  it('says so in plain words', async () => {
    become('operator');
    const res = await call('POST', `/${SPACE}/members`, { userId: USER, role: 'space_admin' });
    expect(((await res.json()) as { error: string }).error).toBe('Only a Space Admin can make someone a Space Admin.');
  });
});
