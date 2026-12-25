import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementTemplates } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let viewer: TestMember;
let drafter: TestMember;
let operator: TestMember;
let sharedId: string;

const edit = (caller: TestOrg | TestMember, source: string) =>
  caller.call('PATCH', `/api/announcement-templates/${sharedId}`, { source, shared: true });

beforeAll(async () => {
  owner = await signUpTestOrg('tpl-shared-edit');
  viewer = await addTestMember(owner, 'tpl-shared-vw', 'space_viewer');
  drafter = await addTestMember(owner, 'tpl-shared-dr', 'space_drafter');
  operator = await addTestMember(owner, 'tpl-shared-op', 'space_operator');
  const made = await owner.call('POST', '/api/announcement-templates', {
    name: 'For everyone',
    source: 'Hello',
    shared: true,
  });
  sharedId = ((await made.json()) as { template: { id: string } }).template.id;
});

afterAll(async () => {
  await getDb().delete(announcementTemplates).where(eq(announcementTemplates.orgId, owner.orgId));
  await viewer.remove();
  await drafter.remove();
  await operator.remove();
  await removeTestOrg(owner);
});

describe('editing a template shared with every Space', () => {
  it('is refused for a Viewer, who can read it but may not draft anywhere', async () => {
    expect((await viewer.call('GET', `/api/announcement-templates/${sharedId}`)).status).toBe(200);
    const res = await edit(viewer, 'Changed by a viewer');
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe(
      'You do not have access to change templates in that Space.',
    );
  });

  it('leaves the text as it was after a refused edit', async () => {
    const [row] = await getDb()
      .select({ source: announcementTemplates.source })
      .from(announcementTemplates)
      .where(eq(announcementTemplates.id, sharedId))
      .limit(1);
    expect(row?.source).toBe('Hello');
  });

  it.each([
    ['a Drafter', () => drafter],
    ['an Operator', () => operator],
    ['the Org Owner', () => owner],
  ])('is allowed for %s', async (_name, who) => {
    expect((await edit(who(), 'Edited')).status).toBe(200);
  });
});
