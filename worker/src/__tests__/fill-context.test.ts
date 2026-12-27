import { describe, it, expect, vi } from 'vitest';

vi.mock('../db/index.js', () => ({
  partnerCustomFields: {},
  partnerFieldDefinitions: {},
  partners: {},
  spaces: {},
  users: {},
}));

import { loadFiller } from '../lib/fill-context.js';

function fakeDb(over: Record<string, unknown> = {}) {
  const q = {
    partnerFieldDefinitions: {
      findMany: vi.fn(async () => [
        { id: 'd1', slug: 'Tier' },
        { id: 'd2', slug: 'renewal_date' },
      ]),
    },
    partners: {
      findMany: vi.fn(async () => [
        { id: 'p1', name: 'Acme Ltd' },
        { id: 'p2', name: 'Bolt Inc' },
      ]),
    },
    partnerCustomFields: {
      findMany: vi.fn(async () => [
        { partnerId: 'p1', fieldDefId: 'd1', value: 'Gold' },
        { partnerId: 'p2', fieldDefId: 'd1', value: 'Silver' },
        { partnerId: 'p2', fieldDefId: 'd2', value: null },
      ]),
    },
    spaces: { findFirst: vi.fn(async () => ({ name: 'Partners' })) },
    users: { findFirst: vi.fn(async () => ({ name: 'Sam', email: 'sam@x.example' })) },
    ...over,
  };
  return { db: { query: q } as never, q };
}

const announcement = { spaceId: 'sp-1', createdBy: 'u-1', sendAt: new Date('2027-03-12T10:00:00Z'), mergeFields: {} };
const channels = [
  { platform: 'email', name: 'ada@x.example', partnerId: 'p1' },
  { platform: 'email', name: 'bo@x.example', partnerId: 'p2' },
  { platform: 'email', name: 'cy@x.example', partnerId: null },
];

describe('loadFiller', () => {
  it('fills each receiver with their own partner values, the name from their record', async () => {
    const { db } = fakeDb();
    const fill = await loadFiller(db, {
      announcement: {
        ...announcement,
        mergeFields: { tier: { source: 'receiver_field' }, who: { source: 'receiver_name' } },
      },
      orgName: 'Gatrevo',
      channels,
    });
    const text = '{{who}} is {{tier|none}}';
    expect(fill(text, channels[0]!)).toBe('Acme Ltd is Gold');
    expect(fill(text, channels[1]!)).toBe('Bolt Inc is Silver');
  });

  it('uses the channel name for a receiver with no partner, and a blank or fallback for fields', async () => {
    const { db } = fakeDb();
    const fill = await loadFiller(db, {
      announcement: {
        ...announcement,
        mergeFields: { tier: { source: 'receiver_field' }, who: { source: 'receiver_name' } },
      },
      orgName: 'Gatrevo',
      channels,
    });
    expect(fill('{{who}} / {{tier|none}}', channels[2]!)).toBe('cy@x.example / none');
  });

  it('treats a saved field with no source as that field, and a value of null as missing', async () => {
    const { db } = fakeDb();
    const fill = await loadFiller(db, { announcement, orgName: 'Gatrevo', channels });
    expect(fill('{{renewal_date|soon}} {{TIER}}', channels[1]!)).toBe('soon Silver');
  });

  it('keeps the old built-in names working', async () => {
    const { db } = fakeDb();
    const fill = await loadFiller(db, { announcement, orgName: 'Gatrevo', channels });
    expect(
      fill('{{partner_name}} / {{org_name}} / {{sender_name}} / {{space_name}} / {{deadline}}', channels[0]!),
    ).toBe('Acme Ltd / Gatrevo / Sam / Partners / March 12, 2027');
  });

  it('reads the values once for the whole send, not once per receiver', async () => {
    const { db, q } = fakeDb();
    const fill = await loadFiller(db, { announcement, orgName: 'Gatrevo', channels });
    for (const c of channels) fill('{{tier}}', c);
    expect(q.partnerFieldDefinitions.findMany).toHaveBeenCalledTimes(1);
    expect(q.partners.findMany).toHaveBeenCalledTimes(1);
    expect(q.partnerCustomFields.findMany).toHaveBeenCalledTimes(1);
  });

  it('reads in pieces for a very large send, never one query per receiver', async () => {
    const { db, q } = fakeDb();
    const many = Array.from({ length: 12_000 }, (_, i) => ({ platform: 'email', name: `n${i}`, partnerId: `p${i}` }));
    await loadFiller(db, { announcement, orgName: 'Gatrevo', channels: many });
    expect(q.partners.findMany).toHaveBeenCalledTimes(3);
  });

  it('reads no saved values when the Space has no saved fields', async () => {
    const { db, q } = fakeDb({ partnerFieldDefinitions: { findMany: vi.fn(async () => []) } });
    await loadFiller(db, { announcement, orgName: 'Gatrevo', channels });
    expect(q.partnerCustomFields.findMany).not.toHaveBeenCalled();
  });

  it('asks for no partner when no receiver has one', async () => {
    const { db, q } = fakeDb();
    await loadFiller(db, {
      announcement,
      orgName: 'Gatrevo',
      channels: [{ platform: 'email', name: 'a', partnerId: null }],
    });
    expect(q.partners.findMany).not.toHaveBeenCalled();
  });
});
