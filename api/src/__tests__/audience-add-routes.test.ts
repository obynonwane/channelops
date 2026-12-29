/** Every route that adds a channel refuses a request with no audience, and a valid import links the audience. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { addChannelRoutes } from './helpers/add-channel-routes.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

const REFUSAL = 'Pick an audience for this channel.';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('audadd');
}, 60_000);

afterAll(async () => {
  await removeTestOrg(org);
});

const withoutAudience: Array<[string, string, object]> = [
  ...addChannelRoutes,
  ['email contacts', '/api/import/:space/email-contacts', { contacts: [{ email: 'a@b.com' }], consentConfirmed: true }],
  ['SMS contacts', '/api/import/:space/sms-contacts', { contacts: [{ phone: '4155550100' }] }],
];

describe('adding a channel without an audience', () => {
  it.each(withoutAudience)('%s is refused', async (_name, path, body) => {
    const res = await org.call('POST', path.replace(':space', org.spaceId), body);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(REFUSAL);
  });

  it.each(withoutAudience)('%s is refused with an empty list', async (_name, path, body) => {
    const res = await org.call('POST', path.replace(':space', org.spaceId), { ...body, audiences: [] });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(REFUSAL);
  });
});

describe('importing contacts with an audience', () => {
  it('creates the audience and puts each new channel in it', async () => {
    await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'email', name: 'Email', status: 'active', meta: {} });
    const res = await org.call('POST', `/api/import/${org.spaceId}/email-contacts`, {
      contacts: [{ email: 'a@acme.com' }, { email: 'b@acme.com' }],
      consentConfirmed: true,
      audiences: ['Exchanges'],
    });
    expect(await res.json()).toMatchObject({ imported: 2, skipped: 0 });
    const listed = (await (await org.call('GET', '/api/channels')).json()) as {
      channels: { audiences: { name: string }[] }[];
    };
    expect(listed.channels.map((c) => c.audiences.map((a) => a.name))).toEqual([['Exchanges'], ['Exchanges']]);
  });
});
