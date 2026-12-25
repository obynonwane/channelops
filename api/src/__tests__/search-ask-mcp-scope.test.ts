import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  channels,
  channelSpaceAssignments,
  frequencyLog,
  monitoredMessages,
  partners,
  platformConnections,
  spaceMembers,
  spaces,
} from '../db/index.js';
import { loadWorkspaceSnapshotData } from '../repositories/workspace-snapshot.js';
import { countConversationsByStatus } from '../repositories/workspace-summaries.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let inTwo: TestMember;
let spaceTwo = '';

const scopeTwo = () => ({ spaceIds: [spaceTwo] });

async function search(who: Pick<TestOrg, 'call'>, q: string, spaceId?: string) {
  const res = await who.call('GET', `/api/search?q=${q}${spaceId ? `&spaceId=${spaceId}` : ''}`);
  expect(res.status).toBe(200);
  return (await res.json()) as {
    announcements: { title: string }[];
    partners: { name: string }[];
    channels: { name: string }[];
  };
}

beforeAll(async () => {
  org = await signUpTestOrg('scope-search');
  const db = getDb();
  const [two] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second Space', createdBy: org.userId })
    .returning();
  spaceTwo = two!.id;
  inTwo = await addTestMember(org, 'scope-member-two', 'space_viewer');
  await db
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.userId, inTwo.userId), eq(spaceMembers.spaceId, org.spaceId)));
  await db
    .insert(spaceMembers)
    .values({ spaceId: spaceTwo, userId: inTwo.userId, role: 'space_viewer', addedBy: org.userId });

  for (const [label, spaceId] of [
    ['one', org.spaceId],
    ['two', spaceTwo],
  ] as const) {
    await db.insert(announcements).values({
      orgId: org.orgId,
      spaceId,
      title: `Quokka ${label}`,
      source: 'x',
      status: 'draft',
      createdBy: org.userId,
    });
    const [p] = await db
      .insert(partners)
      .values({ orgId: org.orgId, spaceId, name: `Quokka partner ${label}` })
      .returning();
    await db.insert(frequencyLog).values({ orgId: org.orgId, partnerId: p!.id });
  }
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'WS' })
    .returning();
  const channel = async (name: string, inSpaces: string[]) => {
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: `C${name}${Date.now()}`,
        name,
        env: 'test',
      })
      .returning();
    for (const spaceId of inSpaces) {
      await db
        .insert(channelSpaceAssignments)
        .values({ channelId: ch!.id, spaceId, assignedBy: org.userId, isPrimary: false });
    }
    return ch!.id;
  };
  const onlyOne = await channel('quokka-only-one', [org.spaceId]);
  const onlyTwo = await channel('quokka-only-two', [spaceTwo]);
  await channel('quokka-both', [org.spaceId, spaceTwo]);
  for (const channelId of [onlyOne, onlyOne, onlyTwo]) {
    await db.insert(monitoredMessages).values({
      orgId: org.orgId,
      channelId,
      senderId: 'U1',
      senderName: 'S',
      body: 'hello',
      classification: 'question',
      confidence: 85,
      status: 'pending',
      priority: 'normal',
      receivedAt: new Date(),
    });
  }
});

afterAll(async () => {
  const db = getDb();
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, spaceTwo));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.spaceId, org.spaceId));
  await db.delete(frequencyLog).where(eq(frequencyLog.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(partners).where(eq(partners.orgId, org.orgId));
  await inTwo.remove();
  await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, spaceTwo));
  await db.delete(spaces).where(eq(spaces.id, spaceTwo));
  await removeTestOrg(org);
});

describe('search', () => {
  it('shows a member only the announcements, partners and channels of their Spaces', async () => {
    const found = await search(inTwo, 'quokka');
    expect(found.announcements.map((a) => a.title)).toEqual(['Quokka two']);
    expect(found.partners.map((p) => p.name)).toEqual(['Quokka partner two']);
    expect(found.channels.map((c) => c.name).sort()).toEqual(['quokka-both', 'quokka-only-two']);
  });

  it('keeps to the Space asked for, and shows an owner every Space without one', async () => {
    const one = await search(org, 'quokka', org.spaceId);
    expect(one.announcements.map((a) => a.title)).toEqual(['Quokka one']);
    expect(one.channels.map((c) => c.name).sort()).toEqual(['quokka-both', 'quokka-only-one']);
    const all = await search(org, 'quokka');
    expect(all.announcements).toHaveLength(2);
    expect(all.partners).toHaveLength(2);
    expect(all.channels).toHaveLength(3);
  });
});

describe('Ask AI and MCP counts', () => {
  it('count only the Space they are asked about', async () => {
    const snap = await loadWorkspaceSnapshotData(getDb(), org.orgId, scopeTwo());
    expect(snap.recentAnnouncements.map((a) => a.title)).toEqual(['Quokka two']);
    expect(Number(snap.partnerCount?.total)).toBe(1);
    expect(Number(snap.channelCount?.total)).toBe(2);
    expect(Number(snap.openConvs?.total)).toBe(1);
    expect(Number(snap.freqHits?.total)).toBe(1);
  });

  it('count every Space when the scope is everything', async () => {
    const snap = await loadWorkspaceSnapshotData(getDb(), org.orgId, null);
    expect(Number(snap.partnerCount?.total)).toBe(2);
    expect(Number(snap.openConvs?.total)).toBe(3);
    expect(Number(snap.freqHits?.total)).toBe(2);
  });

  it('give the MCP conversation summary per Space', async () => {
    const rows = await countConversationsByStatus(getDb(), org.orgId, scopeTwo());
    expect(rows).toEqual([{ status: 'pending', count: 1 }]);
    const all = await countConversationsByStatus(getDb(), org.orgId, null);
    expect(all).toEqual([{ status: 'pending', count: 3 }]);
  });
});
