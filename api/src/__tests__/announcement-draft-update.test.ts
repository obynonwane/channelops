/**
 * Updating a draft from the compose page: the email sender and the attachments are saved on the draft, and the draft
 * rules hold (draft only, drafters only, own organisation only). Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, audiences, orgEmailDomains } from '../db/index.js';
import {
  addTestMember,
  removeTestOrg,
  signUpTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let ownDomain = '';
let foreignDomain = '';

async function newDraft(): Promise<string> {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Draft', source: 'Hello' });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('draft-update');
  other = await signUpTestOrg('draft-update-other');
  viewer = await addTestMember(org, 'draft-update-viewer', 'space_viewer');
  const db = getDb();
  const [own] = await db
    .insert(orgEmailDomains)
    .values({ orgId: org.orgId, domain: 'mine.example.test' })
    .returning({ id: orgEmailDomains.id });
  const [foreign] = await db
    .insert(orgEmailDomains)
    .values({ orgId: other.orgId, domain: 'theirs.example.test' })
    .returning({ id: orgEmailDomains.id });
  ownDomain = own!.id;
  foreignDomain = foreign!.id;
}, 60_000);

afterAll(async () => {
  const db = getDb();
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(audiences).where(eq(audiences.orgId, org.orgId));
  await db.delete(orgEmailDomains).where(eq(orgEmailDomains.orgId, org.orgId));
  await db.delete(orgEmailDomains).where(eq(orgEmailDomains.orgId, other.orgId));
  await viewer.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('updating a draft', () => {
  it('saves the email sender domain and the attachments', async () => {
    const id = await newDraft();
    const res = await org.call('PATCH', `/api/announcements/${id}`, {
      emailDomainId: ownDomain,
      attachmentUrls: ['https://files.example.test/a.pdf'],
    });
    expect(res.status).toBe(200);
    const saved = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(saved?.emailDomainId).toBe(ownDomain);
    expect(saved?.attachmentUrls).toEqual(['https://files.example.test/a.pdf']);
  });

  it('clears the email sender domain and the attachments', async () => {
    const id = await newDraft();
    await org.call('PATCH', `/api/announcements/${id}`, {
      emailDomainId: ownDomain,
      attachmentUrls: ['https://f.example.test/a.pdf'],
    });
    const res = await org.call('PATCH', `/api/announcements/${id}`, { emailDomainId: null, attachmentUrls: [] });
    expect(res.status).toBe(200);
    const saved = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(saved?.emailDomainId).toBeNull();
    expect(saved?.attachmentUrls).toEqual([]);
  });

  it('refuses more than 5 attachments', async () => {
    const id = await newDraft();
    const urls = Array.from({ length: 6 }, (_, i) => `https://files.example.test/${i}.pdf`);
    expect((await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: urls })).status).toBe(400);
  });

  it('refuses another organisation’s email sender domain', async () => {
    const id = await newDraft();
    const res = await org.call('PATCH', `/api/announcements/${id}`, { emailDomainId: foreignDomain });
    expect(res.status).toBe(400);
    const saved = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(saved?.emailDomainId).toBeNull();
  });

  it('saves nothing when the email sender is refused, recipients included', async () => {
    const id = await newDraft();
    const res = await org.call('PATCH', `/api/announcements/${id}`, {
      audienceMode: 'audiences',
      audienceIds: [await testAudienceId(org.orgId, 'Draft update')],
      emailDomainId: foreignDomain,
    });
    expect(res.status).toBe(400);
    const saved = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(saved?.audienceMode).toBe('all');
  });

  it('refuses a person who cannot draft in the Space', async () => {
    const id = await newDraft();
    expect((await viewer.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [] })).status).toBe(403);
  });

  it('does not find another organisation’s draft', async () => {
    const id = await newDraft();
    expect((await other.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [] })).status).toBe(404);
  });

  it('only updates a draft', async () => {
    const id = await newDraft();
    await getDb().update(announcements).set({ status: 'sent' }).where(eq(announcements.id, id));
    expect((await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [] })).status).toBe(400);
  });
});
