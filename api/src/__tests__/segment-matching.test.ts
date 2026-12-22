/**
 * Which partners match a segment's rules. These cases pin the behaviour of the evaluate route so the same answers hold
 * when matching moves from memory into the database. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { partners } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Rule = { field: string; op: string; value?: string };

let org: TestOrg;
const idsByName = new Map<string, string>();

const PARTNERS: { name: string; timezone?: string; meta: Record<string, unknown> | null }[] = [
  { name: 'Alpha Exchange', timezone: 'Europe/London', meta: { region: 'EMEA', tier: 'Gold', tags: ['dex', 'cex'] } },
  { name: 'beta wallet', timezone: 'Asia/Tokyo', meta: { region: 'apac', tier: 'gold' } },
  { name: 'Gamma Labs', meta: { region: '', tier: 'Silver', seats: 5 } },
  { name: 'Delta 100%', timezone: 'Europe/London', meta: { region: 'EMEA_north', flag: true } },
  { name: 'Épsilon', meta: null },
  { name: 'Zeta', meta: { region: null, note: { a: 1 } } },
];

async function matched(rules: Rule[]): Promise<string[]> {
  const created = await org.call('POST', `/api/personalization/spaces/${org.spaceId}/segments`, { name: 'S', rules });
  const { segment } = (await created.json()) as { segment: { id: string } };
  const res = await org.call('GET', `/api/personalization/spaces/${org.spaceId}/segments/${segment.id}/partners`);
  const body = (await res.json()) as { partnerIds: string[]; count: number };
  expect(body.count).toBe(body.partnerIds.length);
  const nameOf = (id: string) => [...idsByName].find(([, v]) => v === id)?.[0] ?? id;
  return body.partnerIds.map(nameOf).sort();
}

beforeAll(async () => {
  org = await signUpTestOrg('segment-match');
  const made = await getDb()
    .insert(partners)
    .values(PARTNERS.map((p) => ({ orgId: org.orgId, spaceId: org.spaceId, ...p })))
    .returning({ id: partners.id, name: partners.name });
  for (const row of made) idsByName.set(row.name, row.id);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(org);
}, 60_000);

const ALL = PARTNERS.map((p) => p.name).sort();

describe('segment rules', () => {
  it('a segment with no rules matches every partner', async () => {
    expect(await matched([])).toEqual(ALL);
  });

  it('"is" compares the whole value and ignores case', async () => {
    expect(await matched([{ field: 'region', op: 'is', value: 'emea' }])).toEqual(['Alpha Exchange']);
    expect(await matched([{ field: 'tier', op: 'is', value: 'GOLD' }])).toEqual(['Alpha Exchange', 'beta wallet']);
  });

  it('"is not" keeps partners with a different or missing value', async () => {
    expect(await matched([{ field: 'tier', op: 'is_not', value: 'gold' }])).toEqual(
      ['Gamma Labs', 'Delta 100%', 'Épsilon', 'Zeta'].sort(),
    );
  });

  it('"contains" and "starts with" match parts of the value, with % and _ taken literally', async () => {
    expect(await matched([{ field: 'region', op: 'contains', value: 'ea' }])).toEqual(
      ['Alpha Exchange', 'Delta 100%'].sort(),
    );
    expect(await matched([{ field: 'region', op: 'starts_with', value: 'EMEA' }])).toEqual(
      ['Alpha Exchange', 'Delta 100%'].sort(),
    );
    expect(await matched([{ field: 'name', op: 'contains', value: '100%' }])).toEqual(['Delta 100%']);
    expect(await matched([{ field: 'name', op: 'contains', value: '_' }])).toEqual([]);
  });

  it('an empty value is contained in, and starts, every value', async () => {
    expect(await matched([{ field: 'region', op: 'contains' }])).toEqual(ALL);
    expect(await matched([{ field: 'region', op: 'starts_with', value: '' }])).toEqual(ALL);
  });

  it('"is set" and "is not set" treat missing, null and empty text as not set', async () => {
    expect(await matched([{ field: 'region', op: 'is_set' }])).toEqual(
      ['Alpha Exchange', 'beta wallet', 'Delta 100%'].sort(),
    );
    expect(await matched([{ field: 'region', op: 'is_not_set' }])).toEqual(['Gamma Labs', 'Épsilon', 'Zeta'].sort());
  });

  it('reads name and timezone from the partner itself', async () => {
    expect(await matched([{ field: 'name', op: 'starts_with', value: 'be' }])).toEqual(['beta wallet']);
    expect(await matched([{ field: 'timezone', op: 'is', value: 'europe/london' }])).toEqual(
      ['Alpha Exchange', 'Delta 100%'].sort(),
    );
    expect(await matched([{ field: 'timezone', op: 'is_not_set' }])).toEqual(['Gamma Labs', 'Épsilon', 'Zeta'].sort());
  });

  it('reads numbers and booleans in meta as text', async () => {
    expect(await matched([{ field: 'seats', op: 'is', value: '5' }])).toEqual(['Gamma Labs']);
    expect(await matched([{ field: 'flag', op: 'is', value: 'true' }])).toEqual(['Delta 100%']);
  });

  it('reads a list in meta as its items joined with commas, and an object as [object Object]', async () => {
    expect(await matched([{ field: 'tags', op: 'is', value: 'dex,cex' }])).toEqual(['Alpha Exchange']);
    expect(await matched([{ field: 'tags', op: 'contains', value: 'cex' }])).toEqual(['Alpha Exchange']);
    expect(await matched([{ field: 'note', op: 'is', value: '[object object]' }])).toEqual(['Zeta']);
  });

  it('lowercases non-English letters too', async () => {
    expect(await matched([{ field: 'name', op: 'is', value: 'épsilon' }])).toEqual(['Épsilon']);
  });

  it('all rules must hold', async () => {
    expect(
      await matched([
        { field: 'tier', op: 'is', value: 'gold' },
        { field: 'region', op: 'starts_with', value: 'a' },
      ]),
    ).toEqual(['beta wallet']);
  });
});
