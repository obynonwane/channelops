/** A draft's attachment links must point at the app's own file storage. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, audiences } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const STORAGE = 'https://files.channelops.test/attachments';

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
  vi.stubEnv('R2_PUBLIC_URL', STORAGE);
  org = await signUpTestOrg('attach-url');
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await getDb().delete(announcements).where(eq(announcements.orgId, org.orgId));
  await getDb().delete(audiences).where(eq(audiences.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

const refused = [
  'https://evil.example/a.pdf',
  'file:///etc/passwd',
  'http://files.channelops.test/attachments/a.pdf',
  'https://files.channelops.test.evil.example/attachments/a.pdf',
  'https://files.channelops.test@evil.example/attachments/a.pdf',
  'https://files.channelops.test/other/a.pdf',
  'https://files.channelops.test/attachments/../secret.pdf',
];

describe('attachment links on a draft', () => {
  it.each(refused)('are refused when created with %s', async (url) => {
    expect((await create([url])).status).toBe(400);
  });

  it.each(refused)('are refused when saved with %s', async (url) => {
    const id = await newDraft();
    expect((await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [url] })).status).toBe(400);
  });

  it('are accepted on the file storage address', async () => {
    const url = `${STORAGE}/org/abc-report.pdf`;
    expect((await create([url])).status).toBe(201);
    const id = await newDraft();
    expect((await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [url] })).status).toBe(200);
  });
});
