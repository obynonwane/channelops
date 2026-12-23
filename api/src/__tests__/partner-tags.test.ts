/** Tag limits and the suggestions read. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { partners } from '../db/index.js';
import { findPartnersByContactEmail } from '../repositories/dsar.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;

const create = (body: Record<string, unknown>) =>
  org.call('POST', '/api/partners', { spaceId: org.spaceId, name: 'P', ...body });
const suggestions = async (o: TestOrg = org, spaceId = org.spaceId) => {
  const res = await o.call('GET', `/api/partners/tags?spaceId=${spaceId}`);
  return { status: res.status, body: (await res.json()) as { tags: { tag: string; count: number }[] } };
};

beforeAll(async () => {
  org = await signUpTestOrg('partner-tags');
  other = await signUpTestOrg('partner-tags-other');
  await getDb()
    .insert(partners)
    .values([
      { orgId: other.orgId, spaceId: other.spaceId, name: 'X', meta: { tags: ['secret-tag'] } },
      { orgId: org.orgId, spaceId: org.spaceId, name: 'Odd', meta: { tags: 'not-a-list' } },
      { orgId: org.orgId, spaceId: org.spaceId, name: 'Old', meta: { email: 'old@acme.com' } },
      { orgId: org.orgId, spaceId: org.spaceId, name: 'Gone', meta: { tags: ['removed'], suppressed: true } },
    ]);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('tag limits', () => {
  it('accepts up to 20 tags of up to 40 characters', async () => {
    const res = await create({ tags: Array.from({ length: 20 }, (_, i) => `t${i}`.padEnd(40, 'x')) });
    expect(res.status).toBe(201);
  });

  it('refuses a 21st tag, a 41-character tag and a blank tag', async () => {
    expect((await create({ tags: Array.from({ length: 21 }, (_, i) => `t${i}`) })).status).toBe(400);
    expect((await create({ tags: ['x'.repeat(41)] })).status).toBe(400);
    expect((await create({ tags: ['  '] })).status).toBe(400);
  });

  it('applies the same limits when editing', async () => {
    const made = (await (await create({ tags: ['a'] })).json()) as { partner: { id: string } };
    const res = await org.call('PATCH', `/api/partners/${made.partner.id}`, { tags: ['x'.repeat(41)] });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/partners/tags', () => {
  it('lists the Space tags, most used first, ignoring removed partners and bad data', async () => {
    for (const tags of [['validators', 'west'], ['validators'], ['validators', 'exchange'], ['west']]) {
      await create({ tags });
    }
    const { status, body } = await suggestions();
    expect(status).toBe(200);
    const top = body.tags.filter((t) => ['validators', 'west', 'exchange'].includes(t.tag));
    expect(top).toEqual([
      { tag: 'validators', count: 3 },
      { tag: 'west', count: 2 },
      { tag: 'exchange', count: 1 },
    ]);
    expect(body.tags.map((t) => t.tag)).not.toContain('removed');
  });

  it("never shows another organisation's tags", async () => {
    expect((await suggestions()).body.tags.map((t) => t.tag)).not.toContain('secret-tag');
    expect((await suggestions(other, other.spaceId)).body.tags).toEqual([{ tag: 'secret-tag', count: 1 }]);
  });

  it("answers not found for a Space that is not the organisation's", async () => {
    expect((await suggestions(org, other.spaceId)).status).toBe(404);
  });

  it('counts a partner once per tag, whatever the capitals, and skips empty entries', async () => {
    await getDb()
      .insert(partners)
      .values([
        { orgId: org.orgId, spaceId: org.spaceId, name: 'D1', meta: { tags: ['dup', 'dup', null, ' '] } },
        { orgId: org.orgId, spaceId: org.spaceId, name: 'D2', meta: { tags: ['Dup'] } },
      ]);
    const tags = (await suggestions()).body.tags;
    expect(tags.filter((t) => t.tag.toLowerCase() === 'dup')).toHaveLength(1);
    expect(tags.find((t) => t.tag.toLowerCase() === 'dup')?.count).toBe(2);
    expect(tags.every((t) => typeof t.tag === 'string' && t.tag.trim() !== '')).toBe(true);
  });

  it('returns at most 50 tags', async () => {
    await getDb()
      .insert(partners)
      .values(
        Array.from({ length: 60 }, (_, i) => ({
          orgId: org.orgId,
          spaceId: org.spaceId,
          name: `bulk ${i}`,
          meta: { tags: [`bulk-${String(i).padStart(2, '0')}`] },
        })),
      );
    expect((await suggestions()).body.tags).toHaveLength(50);
  });
});

describe('GET /api/partners/:id', () => {
  it("says which Space the partner is in, so the page can offer that Space's tags", async () => {
    const made = (await (await create({ tags: ['a'] })).json()) as { partner: { id: string } };
    const res = await org.call('GET', `/api/partners/${made.partner.id}`);
    expect(((await res.json()) as { partner: { spaceId: string } }).partner.spaceId).toBe(org.spaceId);
  });
});

describe('contact email of imported partners', () => {
  it('finds an earlier-imported partner by email for a data request', async () => {
    const found = await findPartnersByContactEmail(getDb(), org.orgId, 'old@acme.com');
    expect(found.map((p) => p.name)).toEqual(['Old']);
  });

  it('shows an email that an earlier import stored as "email"', async () => {
    const res = await org.call('GET', `/api/partners?spaceId=${org.spaceId}&q=Old`);
    const body = (await res.json()) as { partners: { name: string; contactEmail: string | null }[] };
    expect(body.partners.find((p) => p.name === 'Old')?.contactEmail).toBe('old@acme.com');
  });
});
