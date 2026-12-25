import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementTemplates, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

type Template = { id: string; name: string; spaceId: string | null; shared: boolean };

let owner: TestOrg;
let operatorA: TestMember;
let drafterA: TestMember;
let spaceA: string;
let spaceB: string;

const make = (caller: TestOrg | TestMember, body: Record<string, unknown>) =>
  caller.call('POST', '/api/announcement-templates', { source: 'Hello', ...body });
const namesIn = async (caller: TestOrg | TestMember, spaceId?: string) => {
  const res = await caller.call('GET', `/api/announcement-templates${spaceId ? `?spaceId=${spaceId}` : ''}`);
  return ((await res.json()) as { templates: Template[] }).templates.map((t) => t.name).sort();
};

beforeAll(async () => {
  owner = await signUpTestOrg('tpl-space');
  spaceA = owner.spaceId;
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  operatorA = await addTestMember(owner, 'tpl-space-op', 'space_operator');
  drafterA = await addTestMember(owner, 'tpl-space-dr', 'space_drafter');
});

afterAll(async () => {
  await getDb().delete(announcementTemplates).where(eq(announcementTemplates.orgId, owner.orgId));
  await operatorA.remove();
  await drafterA.remove();
  await removeTestOrg(owner);
});

describe('announcement templates are kept per Space', () => {
  it('saves in the Space asked for, and by default in the oldest Space for an Org Owner', async () => {
    const inB = await make(owner, { name: 'In B', spaceId: spaceB });
    expect(inB.status).toBe(201);
    expect(((await inB.json()) as { template: Template }).template).toMatchObject({ spaceId: spaceB, shared: false });
    const dflt = await make(owner, { name: 'Default' });
    expect(((await dflt.json()) as { template: Template }).template.spaceId).toBe(spaceA);
  });

  it('lists a Space’s own templates and the shared ones, never another Space’s', async () => {
    const shared = await make(owner, { name: 'Everywhere', shared: true });
    expect(((await shared.json()) as { template: Template }).template).toMatchObject({ spaceId: null, shared: true });
    expect(await namesIn(owner, spaceA)).toEqual(['Default', 'Everywhere']);
    expect(await namesIn(owner, spaceB)).toEqual(['Everywhere', 'In B']);
  });

  it('shows a member only the Spaces they belong to, and answers 404 for another Space', async () => {
    expect(await namesIn(operatorA)).toEqual(['Default', 'Everywhere']);
    expect((await operatorA.call('GET', `/api/announcement-templates?spaceId=${spaceB}`)).status).toBe(404);
    const [inB] = await getDb()
      .select()
      .from(announcementTemplates)
      .where(eq(announcementTemplates.spaceId, spaceB))
      .limit(1);
    expect((await operatorA.call('GET', `/api/announcement-templates/${inB?.id}`)).status).toBe(404);
    expect((await operatorA.call('DELETE', `/api/announcement-templates/${inB?.id}`)).status).toBe(404);
  });

  it('lets a Drafter save in their Space but not into a Space they are not in', async () => {
    expect((await make(drafterA, { name: 'Drafted' })).status).toBe(201);
    expect((await make(drafterA, { name: 'Sneaky', spaceId: spaceB })).status).toBe(404);
  });

  it('lets only an Org Owner or Admin share a template with every Space', async () => {
    const res = await make(operatorA, { name: 'Wide', shared: true });
    expect(res.status).toBe(403);
  });

  it('keeps a personal template to its author', async () => {
    await make(operatorA, { name: 'Mine', visibility: 'personal' });
    expect(await namesIn(operatorA, spaceA)).toContain('Mine');
    expect(await namesIn(owner, spaceA)).not.toContain('Mine');
  });

  it('shares and unshares an existing template, for an Org Owner only', async () => {
    const made = await make(owner, { name: 'Moves', spaceId: spaceA });
    const { template } = (await made.json()) as { template: Template };
    const share = await owner.call('PATCH', `/api/announcement-templates/${template.id}`, { shared: true });
    expect(((await share.json()) as { template: Template }).template.spaceId).toBeNull();
    const back = await owner.call('PATCH', `/api/announcement-templates/${template.id}`, {
      shared: false,
      spaceId: spaceB,
    });
    expect(((await back.json()) as { template: Template }).template.spaceId).toBe(spaceB);
  });

  it('keeps a template where it is when only its text changes, as the web form sends it', async () => {
    const made = await make(owner, { name: 'Edit me', spaceId: spaceB });
    const { template } = (await made.json()) as { template: Template };
    const res = await owner.call('PATCH', `/api/announcement-templates/${template.id}`, {
      name: 'Edited',
      visibility: 'org',
      shared: false,
    });
    expect(((await res.json()) as { template: Template }).template).toMatchObject({ name: 'Edited', spaceId: spaceB });
  });

  it('lets an Operator edit the text of a template an admin shared', async () => {
    const made = await make(owner, { name: 'Wide one', shared: true });
    const { template } = (await made.json()) as { template: Template };
    const res = await operatorA.call('PATCH', `/api/announcement-templates/${template.id}`, {
      source: 'Changed',
      shared: true,
    });
    expect(res.status).toBe(200);
  });

  it('does not let a non-admin publish a personal template to every Space by making it visible', async () => {
    const made = await make(operatorA, { name: 'Quietly wide', visibility: 'personal', shared: true });
    const { template } = (await made.json()) as { template: Template };
    const res = await operatorA.call('PATCH', `/api/announcement-templates/${template.id}`, { visibility: 'org' });
    expect(res.status).toBe(403);
  });
});
