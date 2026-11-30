import { describe, it, expect } from 'vitest';
import { pickNeedsYou } from '../lib/needs-you';
import type { Announcement, Conversation } from '../lib/api';

function ann(over: Partial<Announcement>): Announcement {
  return {
    id: 'a1',
    title: 'Policy update',
    source: 'body',
    status: 'draft',
    spaceId: 's1',
    createdAt: '2026-11-01T10:00:00Z',
    sendAt: null,
    ...over,
  };
}

function conv(over: Partial<Conversation>): Conversation {
  return {
    id: 'c1',
    orgId: 'o1',
    channelId: 'ch1',
    channelName: 'Ops',
    platform: 'slack',
    partnerName: 'Acme',
    subject: 'Question',
    type: 'question',
    status: 'open',
    priority: 'normal',
    assigneeId: null,
    messageCount: 1,
    lastMessageAt: '2026-11-01T10:00:00Z',
    createdAt: '2026-11-01T10:00:00Z',
    confidence: null,
    ...over,
  };
}

describe('pickNeedsYou', () => {
  it('returns nothing when there is nothing to act on', () => {
    expect(pickNeedsYou([], [])).toEqual([]);
  });

  it('keeps only announcements waiting for approval and open conversations', () => {
    const items = pickNeedsYou(
      [
        ann({ id: 'a1', status: 'draft' }),
        ann({ id: 'a2', status: 'pending_approval' }),
        ann({ id: 'a3', status: 'sent' }),
      ],
      [
        conv({ id: 'c1', status: 'open' }),
        conv({ id: 'c2', status: 'resolved' }),
        conv({ id: 'c3', status: 'snoozed' }),
      ],
    );
    expect(items.map((i) => i.id)).toEqual(['a2', 'c1']);
  });

  it('lists approvals before conversations', () => {
    const items = pickNeedsYou([ann({ id: 'a1', status: 'pending_approval' })], [conv({ id: 'c1' })]);
    expect(items.map((i) => i.kind)).toEqual(['approval', 'reply']);
  });

  it('puts the oldest approval first because it has waited longest', () => {
    const items = pickNeedsYou(
      [
        ann({ id: 'new', status: 'pending_approval', createdAt: '2026-11-03T00:00:00Z' }),
        ann({ id: 'old', status: 'pending_approval', createdAt: '2026-11-01T00:00:00Z' }),
      ],
      [],
    );
    expect(items.map((i) => i.id)).toEqual(['old', 'new']);
  });

  it('puts urgent conversations first, then the most recent', () => {
    const items = pickNeedsYou(
      [],
      [
        conv({ id: 'normal-new', lastMessageAt: '2026-11-05T00:00:00Z' }),
        conv({ id: 'urgent-old', priority: 'urgent', lastMessageAt: '2026-11-01T00:00:00Z' }),
        conv({ id: 'normal-old', lastMessageAt: '2026-11-02T00:00:00Z' }),
      ],
    );
    expect(items.map((i) => i.id)).toEqual(['urgent-old', 'normal-new', 'normal-old']);
  });

  it('gives each item the link to its detail page and a plain title', () => {
    const [a, c] = pickNeedsYou(
      [ann({ id: 'a1', title: 'Holiday hours', status: 'pending_approval' })],
      [conv({ id: 'c1', partnerName: 'Acme', subject: 'Where is my invoice?' })],
    );
    expect(a).toMatchObject({ href: '/announcements/a1', title: 'Holiday hours' });
    expect(c).toMatchObject({ href: '/conversations/c1', title: 'Where is my invoice?', detail: 'Acme' });
  });

  it('does not change the lists it is given', () => {
    const anns = [
      ann({ id: 'b', status: 'pending_approval', createdAt: '2026-11-02T00:00:00Z' }),
      ann({ id: 'a', status: 'pending_approval', createdAt: '2026-11-01T00:00:00Z' }),
    ];
    pickNeedsYou(anns, []);
    expect(anns.map((a) => a.id)).toEqual(['b', 'a']);
  });
});
