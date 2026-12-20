/** A newly created partner comes back in the same shape as the partner list, so the page can show it. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('pcshape');
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('POST /api/partners', () => {
  it('returns the partner as the list shows it: tags, channel count and engagement status included', async () => {
    const res = await org.call('POST', '/api/partners', {
      spaceId: org.spaceId,
      name: 'Acme Corp',
      contactEmail: 'ops@acme.example',
      description: 'Reseller',
    });
    expect(res.status).toBe(201);
    const { partner } = (await res.json()) as { partner: Record<string, unknown> };
    expect(partner).toMatchObject({
      name: 'Acme Corp',
      contactEmail: 'ops@acme.example',
      description: 'Reseller',
      tags: [],
      channelCount: 0,
      engagementStatus: 'active',
      lastContactedAt: null,
    });
  });

  it('matches what the list returns for the same partner', async () => {
    const created = (await (
      await org.call('POST', '/api/partners', { spaceId: org.spaceId, name: 'Beta Ltd' })
    ).json()) as { partner: { id: string } & Record<string, unknown> };
    const list = (await (await org.call('GET', `/api/partners?spaceId=${org.spaceId}`)).json()) as {
      partners: ({ id: string } & Record<string, unknown>)[];
    };
    const listed = list.partners.find((p) => p.id === created.partner.id)!;
    expect(Object.keys(created.partner).sort()).toEqual(Object.keys(listed).sort());
  });
});
