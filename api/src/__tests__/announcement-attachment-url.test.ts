/** A draft's attachment links must point at the app's own file storage. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, audiences } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const HOST = 'https://files.channelops.test';

let org: TestOrg;

const create = (attachmentUrls: string[]) =>
  org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Draft', source: 'Hello', attachmentUrls });

async function newDraft(): Promise<string> {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Draft', source: 'Hello' });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
}

beforeAll(async () => {
  vi.stubEnv('R2_ACCOUNT_ID', 'acct');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('R2_BUCKET_NAME', 'bucket');
  vi.stubEnv('R2_PUBLIC_URL', HOST);
  org = await signUpTestOrg('attach-url');
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await getDb().delete(announcements).where(eq(announcements.orgId, org.orgId));
  await getDb().delete(audiences).where(eq(audiences.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

const refused = (orgId: string) => [
  'https://evil.example/a.pdf',
  'file:///etc/passwd',
  `http://files.channelops.test/attachments/${orgId}/a.pdf`,
  `https://files.channelops.test.evil.example/attachments/${orgId}/a.pdf`,
  `https://files.channelops.test@evil.example/attachments/${orgId}/a.pdf`,
  'https://files.channelops.test/exports/private.csv',
  'https://files.channelops.test/attachments/00000000-0000-4000-8000-000000000000/a.pdf',
  `https://files.channelops.test/attachments/${orgId}/../other/a.pdf`,
];

describe('attachment links on a draft', () => {
  it('are refused when created', async () => {
    for (const url of refused(org.orgId)) expect([url, (await create([url])).status]).toEqual([url, 400]);
  });

  it('are refused when saved', async () => {
    const id = await newDraft();
    for (const url of refused(org.orgId)) {
      const res = await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [url] });
      expect([url, res.status]).toEqual([url, 400]);
    }
  });

  it('are accepted in the organisation’s own upload folder', async () => {
    const url = `${HOST}/attachments/${org.orgId}/abc/report.pdf`;
    expect((await create([url])).status).toBe(201);
    const id = await newDraft();
    expect((await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [url] })).status).toBe(200);
  });

  it('that were saved before stay when the draft is saved again', async () => {
    const id = await newDraft();
    const old = 'https://example.com/old-report.pdf';
    await getDb()
      .update(announcements)
      .set({ attachmentUrls: [old] })
      .where(eq(announcements.id, id));
    const res = await org.call('PATCH', `/api/announcements/${id}`, { title: 'New title', attachmentUrls: [old] });
    expect(res.status).toBe(200);
  });
});
