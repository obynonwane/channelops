/**
 * Every route that takes an announcement id answers an announcement in a Space the caller cannot see the same as an
 * unknown id. Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let operator: TestMember;
let hiddenDraft: string;
let hiddenSent: string;

const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const CHANNEL = '00000000-0000-4000-8000-000000000001';

const routes: Array<[string, string, unknown?]> = [
  ['GET', ''],
  ['DELETE', ''],
  ['POST', '/format'],
  ['POST', '/improve', { instruction: 'shorter' }],
  ['PUT', '/variants/slack', { text: 'x' }],
  ['POST', '/test'],
  ['POST', '/submit', {}],
  ['POST', '/approve'],
  ['POST', '/reject', { note: 'no' }],
  ['GET', '/votes'],
  ['POST', '/cancel'],
  ['POST', '/unschedule'],
  ['GET', '/delivery'],
  ['POST', `/deliveries/${CHANNEL}/retry`],
  ['GET', '/variants'],
  ['GET', '/link-stats'],
  ['GET', '/versions'],
  ['POST', '/versions', { source: 'x' }],
  ['POST', '/versions/1/restore'],
  ['POST', '/correct', { correctedSource: 'x' }],
  ['GET', '/acks'],
  ['POST', '/acks/remind'],
  ['POST', '/retry-sms-failed'],
];

const idOf = async (res: Response) => {
  const id = ((await res.json()) as { announcement?: { id: string } }).announcement?.id;
  if (!res.ok || !id) throw new Error(`setup failed: announcement not created (${res.status})`);
  return id;
};

beforeAll(async () => {
  owner = await signUpTestOrg('routes-unseen');
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  const spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  operator = await addTestMember(owner, 'routes-unseen-op', 'space_operator');
  const create = (title: string) => owner.call('POST', '/api/announcements', { spaceId: spaceB, title, source: 'x' });
  hiddenDraft = await idOf(await create('Draft in B'));
  hiddenSent = await idOf(await create('Sent in B'));
  await getDb().update(announcements).set({ status: 'sent' }).where(eq(announcements.id, hiddenSent));
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await operator.remove();
  await removeTestOrg(owner);
});

describe('announcement routes and a Space the caller cannot see', () => {
  for (const [method, suffix, body] of routes) {
    it(`${method} /:id${suffix} answers it the same as an unknown id`, async () => {
      const call = (id: string) => operator.call(method, `/api/announcements/${id}${suffix}`, body);
      const unknown = await call(UNKNOWN);
      expect(unknown.status).toBe(404);
      const unknownBody = await unknown.json();
      for (const id of [hiddenDraft, hiddenSent]) {
        const hidden = await call(id);
        expect(hidden.status).toBe(404);
        expect(await hidden.json()).toEqual(unknownBody);
      }
    });
  }
});
