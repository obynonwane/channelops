/** Email contacts are added only when the person adding them confirms the recipients expect the mail; who and when is kept. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
const db = getDb();

beforeAll(async () => {
  org = await signUpTestOrg('consent');
  await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'email', name: 'Email', status: 'active', meta: {} });
});
afterAll(() => removeTestOrg(org));

const channelFor = (address: string) =>
  db.query.channels.findFirst({
    where: and(eq(channels.orgId, org.orgId), eq(channels.platform, 'email'), eq(channels.externalId, address)),
  });
const contacts = (email: string, extra: object = {}) =>
  org.call('POST', `/api/import/${org.spaceId}/email-contacts`, {
    contacts: [{ email }],
    audiences: ['Partners'],
    ...extra,
  });
const csv = (email: string, consent?: string) => {
  const form = new FormData();
  form.append('file', new File([`email,name\n${email},Ada`], 'x.csv', { type: 'text/csv' }));
  form.append('audiences', 'Partners');
  if (consent !== undefined) form.append('consentConfirmed', consent);
  return org.callForm('POST', `/api/import/${org.spaceId}/email-channels`, form);
};

describe('adding email contacts one by one', () => {
  it('is refused, and adds nothing, without the confirmation', async () => {
    expect((await contacts('no-consent@acme.example')).status).toBe(400);
    expect(await channelFor('no-consent@acme.example')).toBeUndefined();
  });

  it('is refused when the confirmation is false', async () => {
    expect((await contacts('false-consent@acme.example', { consentConfirmed: false })).status).toBe(400);
    expect(await channelFor('false-consent@acme.example')).toBeUndefined();
  });

  it('keeps who confirmed and when with the channel', async () => {
    const before = Date.now();
    const res = await contacts('yes@acme.example', { consentConfirmed: true });
    expect(res.status).toBe(200);
    const row = await channelFor('yes@acme.example');
    expect(row?.consentConfirmedBy).toBe(org.userId);
    expect(row?.consentConfirmedAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });
});

describe('importing email contacts from a file', () => {
  it('is refused, and adds nothing, without the confirmation', async () => {
    expect((await csv('csv-none@acme.example')).status).toBe(400);
    expect((await csv('csv-false@acme.example', 'false')).status).toBe(400);
    expect(await channelFor('csv-none@acme.example')).toBeUndefined();
    expect(await channelFor('csv-false@acme.example')).toBeUndefined();
  });

  it('keeps who confirmed and when with each channel', async () => {
    expect((await csv('csv-yes@acme.example', 'true')).status).toBe(200);
    const row = await channelFor('csv-yes@acme.example');
    expect(row?.consentConfirmedBy).toBe(org.userId);
    expect(row?.consentConfirmedAt).toBeInstanceOf(Date);
  });
});
