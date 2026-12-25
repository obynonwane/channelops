/**
 * The role-by-route matrix of the DEV-129 spec: each Space-scoped write route is called by a person with no
 * membership in the Space, a Viewer, a Drafter, an Operator and the Space Admin. Callers below `needs` must be
 * refused (403 or 404); callers at or above it must get past the check (`allowed` is skipped where the probe cannot
 * reach the success path). Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcementTemplates,
  announcements,
  auditLog,
  endpointMonitors,
  outboundWebhooks,
  campaigns,
  reminderConfigs,
  spaces,
  spaceMembers,
} from '../db/index.js';
import {
  signUpTestOrg,
  addTestMember,
  removeTestOrg,
  createTestPartner,
  type TestOrg,
  type TestMember,
} from './helpers/test-org.js';

type Caller = TestOrg | TestMember;
let owner: TestOrg;
const who: Record<string, Caller> = {};
const members: TestMember[] = [];
let spaceA = '';
let spaceB = '';

let hop = 0;
const fresh = (): Record<string, string> => ({ 'x-forwarded-for': `10.9.${Math.floor(hop / 250)}.${hop++ % 250}` });

async function json<T>(r: Response | Promise<Response>): Promise<T> {
  return (await r).json() as Promise<T>;
}

const RANK = { outsider: -1, viewer: 0, drafter: 1, operator: 2, admin: 3 } as const;
type Role = keyof typeof RANK;
type Probe = {
  name: string;
  needs: Role;
  checkAllowed: boolean;
  make: () => Promise<{ method: string; path: string; body?: unknown }>;
};
const probes: Probe[] = [];
const add = (name: string, needs: Role, checkAllowed: boolean, make: Probe['make']) =>
  probes.push({ name, needs, checkAllowed, make });

async function draftId(): Promise<string> {
  const r = await json<{ announcement: { id: string } }>(
    owner.call('POST', '/api/announcements', { spaceId: spaceA, title: 'Fixture', source: 'Hello' }, fresh()),
  );
  if (!r.announcement) throw new Error(JSON.stringify(r));
  return r.announcement.id;
}

beforeAll(async () => {
  owner = await signUpTestOrg('role-matrix');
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
});

add('POST /announcements', 'drafter', true, async () => ({
  method: 'POST',
  path: '/api/announcements',
  body: { spaceId: spaceA, title: 'P', source: 'x' },
}));
add('PATCH /announcements/:id', 'drafter', true, async () => ({
  method: 'PATCH',
  path: `/api/announcements/${await draftId()}`,
  body: { title: 'P2' },
}));
add('DELETE /announcements/:id', 'drafter', true, async () => ({
  method: 'DELETE',
  path: `/api/announcements/${await draftId()}`,
}));
add('POST /announcements/:id/format', 'drafter', true, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/format`,
}));
add('POST /announcements/:id/improve', 'drafter', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/improve`,
}));
add('PUT /announcements/:id/variants/slack', 'drafter', false, async () => ({
  method: 'PUT',
  path: `/api/announcements/${await draftId()}/variants/slack`,
  body: { text: 'x' },
}));
add('POST /announcements/:id/versions', 'drafter', true, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/versions`,
  body: { label: 'v' },
}));
add('POST /announcements/:id/test', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/test`,
}));
add('POST /announcements/:id/submit', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/submit`,
  body: {},
}));
add('POST /announcements/:id/approve', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/approve`,
}));
add('POST /announcements/:id/reject', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/reject`,
  body: { reason: 'no' },
}));
add('POST /announcements/:id/cancel', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/cancel`,
}));
add('POST /announcements/:id/correct', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/correct`,
  body: { correctedSource: 'x' },
}));
add('POST /announcements/:id/acks/remind', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/acks/remind`,
}));
add('POST /announcements/:id/retry-sms-failed', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/announcements/${await draftId()}/retry-sms-failed`,
}));
add('POST /campaigns', 'operator', true, async () => ({
  method: 'POST',
  path: '/api/campaigns',
  body: { spaceId: spaceA, name: 'C' },
}));
const campaign = async () =>
  (
    await json<{ campaign: { id: string } }>(
      owner.call('POST', '/api/campaigns', { spaceId: spaceA, name: 'F' }, fresh()),
    )
  ).campaign.id;
add('PUT /campaigns/:id', 'operator', true, async () => ({
  method: 'PUT',
  path: `/api/campaigns/${await campaign()}`,
  body: { name: 'N' },
}));
add('DELETE /campaigns/:id', 'operator', true, async () => ({
  method: 'DELETE',
  path: `/api/campaigns/${await campaign()}`,
}));
add('POST /reminders', 'operator', false, async () => ({
  method: 'POST',
  path: '/api/reminders',
  body: { spaceId: spaceA, title: 'R', message: 'm' },
}));
const reminder = async (status: 'active' | 'paused' = 'active') => {
  const [row] = await getDb()
    .insert(reminderConfigs)
    .values({ orgId: owner.orgId, spaceId: spaceA, title: 'F', message: 'm', status, createdBy: owner.userId })
    .returning({ id: reminderConfigs.id });
  return row?.id ?? '';
};
add('PATCH /reminders/:id', 'operator', true, async () => ({
  method: 'PATCH',
  path: `/api/reminders/${await reminder('paused')}`,
  body: { title: 'N' },
}));
add('POST /reminders/:id/pause', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/reminders/${await reminder()}/pause`,
}));
add('POST /audiences', 'operator', true, async () => ({
  method: 'POST',
  path: '/api/audiences',
  body: { spaceId: spaceA, name: `A${Math.random()}` },
}));
const audience = async () =>
  (
    await json<{ audience: { id: string } }>(
      owner.call('POST', '/api/audiences', { spaceId: spaceA, name: `F${Math.random()}` }),
    )
  ).audience.id;
add('PATCH /audiences/:id', 'operator', true, async () => ({
  method: 'PATCH',
  path: `/api/audiences/${await audience()}`,
  body: { name: `N${Math.random()}` },
}));
add('DELETE /audiences/:id', 'operator', true, async () => ({
  method: 'DELETE',
  path: `/api/audiences/${await audience()}`,
}));
add('POST /announcement-templates', 'drafter', true, async () => ({
  method: 'POST',
  path: '/api/announcement-templates',
  body: { spaceId: spaceA, name: 'T', title: 'T', source: 'x' },
}));
const template = async () =>
  (
    await json<{ template: { id: string } }>(
      owner.call(
        'POST',
        '/api/announcement-templates',
        { spaceId: spaceA, name: 'F', title: 'T', source: 'x' },
        fresh(),
      ),
    )
  ).template.id;
add('PATCH /announcement-templates/:id', 'drafter', true, async () => ({
  method: 'PATCH',
  path: `/api/announcement-templates/${await template()}`,
  body: { name: 'N' },
}));
add('DELETE /announcement-templates/:id', 'admin', true, async () => ({
  method: 'DELETE',
  path: `/api/announcement-templates/${await template()}`,
}));
add('POST /webhooks', 'admin', true, async () => ({
  method: 'POST',
  path: '/api/webhooks',
  body: { spaceId: spaceA, name: 'W', url: 'https://example.com/h', events: ['announcement.sent'] },
}));
const webhook = async () =>
  (
    await json<{ webhook: { id: string } }>(
      owner.call(
        'POST',
        '/api/webhooks',
        { spaceId: spaceA, name: 'F', url: 'https://example.com/h', events: ['announcement.sent'] },
        fresh(),
      ),
    )
  ).webhook.id;
add('DELETE /webhooks/:id', 'admin', true, async () => ({
  method: 'DELETE',
  path: `/api/webhooks/${await webhook()}`,
}));
add('POST /endpoint-monitors', 'admin', true, async () => ({
  method: 'POST',
  path: '/api/endpoint-monitors',
  body: { spaceId: spaceA, name: 'M', url: 'https://example.com/up' },
}));
add('POST /partners', 'operator', true, async () => ({
  method: 'POST',
  path: '/api/partners',
  body: { spaceId: spaceA, name: 'P' },
}));
add('PATCH /partners/:id', 'operator', true, async () => ({
  method: 'PATCH',
  path: `/api/partners/${await createTestPartner(owner)}`,
  body: { name: 'N' },
}));
add('DELETE /partners/:id', 'operator', true, async () => ({
  method: 'DELETE',
  path: `/api/partners/${await createTestPartner(owner)}`,
}));
add('POST /partners/:id/remove', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/partners/${await createTestPartner(owner)}/remove`,
  body: {},
}));
add('POST /partners/:id/portal-token/regenerate', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/partners/${await createTestPartner(owner)}/portal-token/regenerate`,
}));
add('POST /partners/:id/verify-contact', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/partners/${await createTestPartner(owner)}/verify-contact`,
}));
add('POST /announcements/:id/versions/1/restore', 'drafter', true, async () => {
  const id = await draftId();
  await owner.call('POST', `/api/announcements/${id}/versions`, {}, fresh());
  return { method: 'POST', path: `/api/announcements/${id}/versions/1/restore` };
});
add('GET /announcements/:id/versions', 'viewer', true, async () => ({
  method: 'GET',
  path: `/api/announcements/${await draftId()}/versions`,
}));
add('GET /partners/:id', 'viewer', true, async () => ({
  method: 'GET',
  path: `/api/partners/${await createTestPartner(owner)}`,
}));
add('GET /partners/:id/portal-token', 'operator', true, async () => ({
  method: 'GET',
  path: `/api/partners/${await createTestPartner(owner)}/portal-token`,
}));

add('GET /partners?spaceId', 'viewer', true, async () => ({ method: 'GET', path: `/api/partners?spaceId=${spaceA}` }));
add('PUT /partners/:id/custom-fields/:def', 'operator', false, async () => ({
  method: 'PUT',
  path: `/api/personalization/partners/${await createTestPartner(owner)}/custom-fields/${crypto.randomUUID()}`,
  body: { value: 'x' },
}));
add('POST /partners/:id/designated-contacts', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/personalization/partners/${await createTestPartner(owner)}/designated-contacts`,
  body: { name: 'Contact' },
}));
add('POST /spaces/:id/field-definitions', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/personalization/spaces/${spaceA}/field-definitions`,
  body: { slug: `f_${Math.random().toString(36).slice(2, 8)}`, label: 'F' },
}));
add('POST /spaces/:id/segments', 'operator', true, async () => ({
  method: 'POST',
  path: `/api/personalization/spaces/${spaceA}/segments`,
  body: { name: `S${Math.random()}`, rules: [] },
}));
add('POST /import/:spaceId/email-contacts', 'operator', false, async () => ({
  method: 'POST',
  path: `/api/import/${spaceA}/email-contacts`,
  body: { contacts: [{ email: `c${Math.random().toString(36).slice(2, 8)}@example.com` }] },
}));

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await getDb().delete(campaigns).where(eq(campaigns.orgId, owner.orgId));
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, owner.orgId));
  await getDb().delete(announcementTemplates).where(eq(announcementTemplates.orgId, owner.orgId));
  await getDb().delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, owner.orgId));
  await getDb().delete(endpointMonitors).where(eq(endpointMonitors.orgId, owner.orgId));
  for (const m of members) await m.remove();
  await removeTestOrg(owner);
});

describe('role and route matrix', () => {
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
    expect({ shouldBeRefused: refused, shouldBeAllowed: wrongly }).toEqual({
      shouldBeRefused: [],
      shouldBeAllowed: [],
    });
  });
});
