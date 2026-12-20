/** A removed partner no longer appears in the partner list. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('premove');
}, 60_000);

afterAll(() => removeTestOrg(org));

const names = async () => {
  const res = await org.call('GET', `/api/partners?spaceId=${org.spaceId}`);
  return ((await res.json()) as { partners: { name: string }[] }).partners.map((p) => p.name);
};

describe('POST /api/partners/:id/remove', () => {
  it('takes the partner out of the list, and leaves the others', async () => {
    const make = async (name: string) =>
      (
        (await (await org.call('POST', '/api/partners', { spaceId: org.spaceId, name })).json()) as {
          partner: { id: string };
        }
      ).partner.id;
    const goneId = await make('Leaving Co');
    await make('Staying Co');
    expect(await names()).toEqual(['Leaving Co', 'Staying Co']);

    const res = await org.call('POST', `/api/partners/${goneId}/remove`, { sendFarewell: false });
    expect(res.status).toBe(200);
    expect(await names()).toEqual(['Staying Co']);
  });

  it('also takes it out of search and out of its own page', async () => {
    const id = (
      (await (await org.call('POST', '/api/partners', { spaceId: org.spaceId, name: 'Zebra Hidden Co' })).json()) as {
        partner: { id: string };
      }
    ).partner.id;
    const found = async () =>
      ((await (await org.call('GET', '/api/search?q=Zebra')).json()) as { partners: { name: string }[] }).partners;
    expect(await found()).toHaveLength(1);

    await org.call('POST', `/api/partners/${id}/remove`, { sendFarewell: false });
    expect(await found()).toHaveLength(0);
    expect((await org.call('GET', `/api/partners/${id}`)).status).toBe(404);
  });
});
