/** `GET /api/announcements/:id/acks` names the people who pressed Confirm. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import {
  announcementAcks,
  announcementConfirmations,
  announcements,
  channels,
  channelSpaceAssignments,
  platformConnections,
} from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

type AckRow = {
  id: string;
  confirmedCount: number;
  confirmedBy: Array<{ name: string; at: string }>;
};

let org: TestOrg;
let other: TestOrg;
let announcementId: string;
let quietAckId: string;
let busyAckId: string;
let connectionId: string;

beforeAll(async () => {
  org = await signUpTestOrg('confirm-names');
  other = await signUpTestOrg('confirm-names-other');
  const db = getDb();
  const [connection] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'discord', name: 'discord', meta: {} })
    .returning();
  connectionId = connection!.id;
  const channelIds: string[] = [];
  for (const name of ['quiet', 'busy']) {
    const [channel] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: connection!.id, platform: 'discord', externalId: name, name })
      .returning();
    await db
      .insert(channelSpaceAssignments)
      .values({ channelId: channel!.id, spaceId: org.spaceId, assignedBy: org.userId });
    channelIds.push(channel!.id);
  }
  const [announcement] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'Hi', source: 'Hi', createdBy: org.userId })
    .returning();
  announcementId = announcement!.id;
  const [quiet, busy] = await db
    .insert(announcementAcks)
    .values(channelIds.map((channelId) => ({ announcementId, channelId, channelLabel: channelId.slice(0, 4) })))
    .returning();
  quietAckId = quiet!.id;
  busyAckId = busy!.id;
  await db.insert(announcementConfirmations).values(
    Array.from({ length: 12 }, (_, i) => ({
      announcementId,
      ackId: busyAckId,
      channelId: channelIds[1]!,
      discordUserId: `u${i}`,
      displayName: `Person ${i}`,
      confirmedAt: new Date(Date.UTC(2027, 0, 1, 10, i)),
    })),
  );
});

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(other);
});

const load = async (caller: TestOrg) => {
  const res = await caller.call('GET', `/api/announcements/${announcementId}/acks`);
  return { status: res.status, body: (await res.json()) as { acks?: AckRow[] } };
};

describe('GET /api/announcements/:id/acks', () => {
  it('counts the people and names the newest ten, newest first', async () => {
    const { status, body } = await load(org);
    expect(status).toBe(200);
    const busy = body.acks!.find((a) => a.id === busyAckId)!;
    expect(busy.confirmedCount).toBe(12);
    expect(busy.confirmedBy).toHaveLength(10);
    expect(busy.confirmedBy[0]!.name).toBe('Person 11');
    expect(busy.confirmedBy[9]!.name).toBe('Person 2');
  });

  it('gives a channel nobody pressed on a zero count and no names', async () => {
    const quiet = (await load(org)).body.acks!.find((a) => a.id === quietAckId)!;
    expect(quiet.confirmedCount).toBe(0);
    expect(quiet.confirmedBy).toEqual([]);
  });

  it('keeps a quiet channel its names when a busy channel has far more, and newer, presses', async () => {
    const db = getDb();
    const [oldChannel] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: connectionId,
        platform: 'discord',
        externalId: 'old',
        name: 'old',
      })
      .returning();
    const [third] = await db
      .insert(announcementAcks)
      .values({ announcementId, channelId: oldChannel!.id, channelLabel: 'old news', ackToken: 'tok-old-news' })
      .returning();
    await db.insert(announcementConfirmations).values(
      ['Old One', 'Old Two'].map((displayName, i) => ({
        announcementId,
        ackId: third!.id,
        channelId: oldChannel!.id,
        discordUserId: `old${i}`,
        displayName,
        confirmedAt: new Date(Date.UTC(2020, 0, 1, 10, i)),
      })),
    );
    const row = (await load(org)).body.acks!.find((a) => a.id === third!.id)!;
    expect(row.confirmedCount).toBe(2);
    expect(row.confirmedBy.map((p) => p.name)).toEqual(['Old Two', 'Old One']);
  });

  it("answers 404 with no names for another organisation's announcement", async () => {
    const { status, body } = await load(other);
    expect(status).toBe(404);
    expect(JSON.stringify(body)).not.toContain('Person');
  });
});
