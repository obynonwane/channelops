/**
 * Partners, segments and the partners a segment matches are read one page at a time, in name order, with search and the
 * engagement filter on the server. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channels, partners, platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type PartnerPage = {
  partners: { id: string; name: string; channelCount: number; engagementStatus: string }[];
  nextCursor: string | null;
  total?: number;
};
type Page<K extends string, T> = { [key in K]: T[] } & { nextCursor: string | null; total?: number; count?: number };

let org: TestOrg;
let other: TestOrg;

const names = (page: PartnerPage) => page.partners.map((p) => p.name);

async function read(query: string): Promise<{ status: number; body: PartnerPage }> {
  const res = await org.call('GET', `/api/partners?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as PartnerPage };
}

beforeAll(async () => {
  org = await signUpTestOrg('partner-paging');
  other = await signUpTestOrg('partner-paging-other');
  const db = getDb();
  const made = await db
    .insert(partners)
    .values([
      ...Array.from({ length: 11 }, (_, i) => ({
        orgId: org.orgId,
        spaceId: org.spaceId,
        name: i === 4 ? '50%-off Ltd' : `Partner ${String(i).padStart(2, '0')}`,
        engagementStatus: i < 3 ? 'at_risk' : i < 5 ? 'inactive' : 'active',
        meta: { region: i % 2 === 0 ? 'EMEA' : 'APAC' },
      })),
      { orgId: org.orgId, spaceId: org.spaceId, name: 'Hidden One', meta: { suppressed: true } },
      { orgId: other.orgId, spaceId: other.spaceId, name: 'Partner 99', meta: { region: 'EMEA' } },
    ])
    .returning({ id: partners.id, name: partners.name });
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const first = made.find((p) => p.name === 'Partner 00')!;
  await db.insert(channels).values([
    {
      orgId: org.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: 'a',
      name: 'a',
      partnerId: first.id,
    },
    {
      orgId: org.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: 'b',
      name: 'b',
      partnerId: first.id,
    },
    {
      orgId: org.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: 'c',
      name: 'c',
      partnerId: first.id,
      removedAt: new Date(),
    },
  ]);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/partners paging', () => {
  it('returns the first page in name order with a total, and counts only live channels', async () => {
    const { status, body } = await read('limit=4');
    expect(status).toBe(200);
    expect(names(body)).toEqual(['50%-off Ltd', 'Partner 00', 'Partner 01', 'Partner 02']);
    expect(body.total).toBe(11);
    expect(body.nextCursor).toBeTruthy();
    expect(body.partners.find((p) => p.name === 'Partner 00')?.channelCount).toBe(2);
  });

  it('walks every partner once, with no repeats or gaps, and no total after the first page', async () => {
    const seen: string[] = [];
    let cursor = '';
    for (let guard = 0; guard < 10; guard++) {
      const { body } = await read(`limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      if (cursor) expect(body.total).toBeUndefined();
      seen.push(...names(body));
      if (!body.nextCursor) break;
      cursor = body.nextCursor;
    }
    expect(seen).toHaveLength(11);
    expect(new Set(seen).size).toBe(11);
    expect(seen).not.toContain('Hidden One');
    expect(seen).not.toContain('Partner 99');
  });

  it('searches by name across every row, taking % literally', async () => {
    expect(names((await read('q=partner 1')).body)).toEqual(['Partner 10']);
    expect(names((await read('q=%25')).body)).toEqual(['50%-off Ltd']);
    expect((await read('q=%25')).body.total).toBe(1);
  });

  it('filters by engagement together with search', async () => {
    const risk = await read('engagement=at_risk');
    expect(names(risk.body)).toEqual(['Partner 00', 'Partner 01', 'Partner 02']);
    expect(risk.body.total).toBe(3);
    expect(names((await read('engagement=at_risk&q=01')).body)).toEqual(['Partner 01']);
  });

  it('refuses a bad cursor and an oversized limit, and ignores an engagement it does not know', async () => {
    const bad = await org.call('GET', `/api/partners?spaceId=${org.spaceId}&cursor=nonsense`);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/no longer available/i);
    const unknown = await read('engagement=all');
    expect(unknown.status).toBe(200);
    expect(unknown.body.total).toBe(11);
    expect((await read('limit=101')).status).toBe(400);
  });

  it('does not show another organisation a Space it cannot see', async () => {
    const res = await other.call('GET', `/api/partners?spaceId=${org.spaceId}`);
    expect(res.status).toBe(404);
  });
});

describe('segments', () => {
  it('pages the segments of a Space in name order', async () => {
    for (const name of ['Beta', 'alpha', 'Gamma']) {
      await org.call('POST', `/api/personalization/spaces/${org.spaceId}/segments`, { name, rules: [] });
    }
    const first = await org.call('GET', `/api/personalization/spaces/${org.spaceId}/segments?limit=2`);
    const page = (await first.json()) as Page<'segments', { name: string }>;
    expect(page.segments.map((s) => s.name)).toEqual(['alpha', 'Beta']);
    expect(page.total).toBe(3);
    const next = await org.call(
      'GET',
      `/api/personalization/spaces/${org.spaceId}/segments?limit=2&cursor=${page.nextCursor}`,
    );
    const rest = (await next.json()) as Page<'segments', { name: string }>;
    expect(rest.segments.map((s) => s.name)).toEqual(['Gamma']);
    expect(rest.nextCursor).toBeNull();
  });

  it('pages the partners that match, with the count on the first page', async () => {
    const created = await org.call('POST', `/api/personalization/spaces/${org.spaceId}/segments`, {
      name: 'EMEA',
      rules: [{ field: 'region', op: 'is', value: 'emea' }],
    });
    const { segment } = (await created.json()) as { segment: { id: string } };
    const url = `/api/personalization/spaces/${org.spaceId}/segments/${segment.id}/partners`;
    const first = (await (await org.call('GET', `${url}?limit=2`)).json()) as Page<'partnerIds', string>;
    expect(first.count).toBe(6);
    expect(first.partnerIds).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const ids = [...first.partnerIds];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = (await (await org.call('GET', `${url}?limit=2&cursor=${cursor}`)).json()) as Page<
        'partnerIds',
        string
      >;
      expect(page.count).toBeUndefined();
      ids.push(...page.partnerIds);
      cursor = page.nextCursor;
    }
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    expect((await org.call('GET', `${url}?cursor=nonsense`)).status).toBe(400);
  });
});
