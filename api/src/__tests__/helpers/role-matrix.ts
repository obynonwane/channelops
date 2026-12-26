/**
 * The harness of the role-by-route matrix: one org with a Space Admin (the owner), an Operator, a Drafter, a
 * Viewer and a person who is in a different Space only. A probe names a route, the lowest role that may call it and
 * how to build the request; `runMatrix` calls it as every role and checks who was refused.
 */
import { describe, it, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../../database.js';
import { auditLog, spaces, spaceMembers } from '../../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './test-org.js';

type Caller = TestOrg | TestMember;

export const RANK = { outsider: -1, viewer: 0, drafter: 1, operator: 2, admin: 3 } as const;
export type Role = keyof typeof RANK;
export type Probe = {
  name: string;
  needs: Role;
  checkAllowed: boolean;
  make: () => Promise<{ method: string; path: string; body?: unknown }>;
};

let hop = 0;
export const fresh = (): Record<string, string> => ({
  'x-forwarded-for': `10.9.${Math.floor(hop / 250)}.${hop++ % 250}`,
});

export async function json<T>(r: Response | Promise<Response>): Promise<T> {
  return (await r).json() as Promise<T>;
}

export type Matrix = {
  readonly owner: TestOrg;
  readonly spaceA: string;
  readonly spaceB: string;
  add: (name: string, needs: Role, checkAllowed: boolean, make: Probe['make']) => void;
};

/** Registers the org setup, the cleanup and one test per probe. `setup` and `cleanup` run inside them. */
export function roleMatrix(opts: {
  label: string;
  title: string;
  fill: (m: Matrix) => void;
  setup?: (org: TestOrg) => Promise<void>;
  cleanup?: (org: TestOrg) => Promise<void>;
}): void {
  let owner!: TestOrg;
  const who: Record<string, Caller> = {};
  const members: TestMember[] = [];
  let spaceA = '';
  let spaceB = '';
  const probes: Probe[] = [];

  beforeAll(async () => {
    owner = await signUpTestOrg(opts.label);
    spaceA = owner.spaceId;
    const [b] = await getDb()
      .insert(spaces)
      .values({ orgId: owner.orgId, name: 'Other', createdBy: owner.userId })
      .returning({ id: spaces.id });
    spaceB = b?.id ?? '';
    who.admin = owner;
    for (const [k, role] of [
      ['viewer', 'space_viewer'],
      ['drafter', 'space_drafter'],
      ['operator', 'space_operator'],
    ] as const) {
      const m = await addTestMember(owner, `rm-${k}`, role);
      members.push(m);
      who[k] = m;
    }
    const out = await addTestMember(owner, 'rm-out', 'space_viewer');
    members.push(out);
    await getDb().delete(spaceMembers).where(eq(spaceMembers.userId, out.userId));
    await getDb()
      .insert(spaceMembers)
      .values({ spaceId: spaceB, userId: out.userId, role: 'space_viewer', addedBy: owner.userId });
    who.outsider = out;
    await opts.setup?.(owner);
  }, 120_000);

  afterAll(async () => {
    await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
    await opts.cleanup?.(owner);
    for (const m of members) await m.remove();
    await removeTestOrg(owner);
  });

  opts.fill({
    get owner() {
      return owner;
    },
    get spaceA() {
      return spaceA;
    },
    get spaceB() {
      return spaceB;
    },
    add: (name, needs, checkAllowed, make) => probes.push({ name, needs, checkAllowed, make }),
  });

  describe(opts.title, () => {
    it.each(probes.map((p) => [p.name, p] as const))('%s', async (_name, probe) => {
      const refused: string[] = [];
      const wrongly: string[] = [];
      for (const role of Object.keys(RANK) as Role[]) {
        const req = await probe.make();
        const res = await who[role]!.call(req.method, req.path, req.body, fresh());
        const denied = res.status === 403 || res.status === 404;
        if (RANK[role] < RANK[probe.needs]) {
          if (!denied) refused.push(`${role}:${res.status}`);
        } else if (probe.checkAllowed && denied) {
          wrongly.push(`${role}:${res.status}`);
        }
      }
      const problems = [
        ...refused.map((r) => `${r} should have been refused`),
        ...wrongly.map((r) => `${r} should have been allowed`),
      ];
      if (problems.length > 0) throw new Error(problems.join('; '));
    });
  });
}
