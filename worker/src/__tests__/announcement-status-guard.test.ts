/**
 * A live send only goes out for an announcement that is meant to go out now: a draft, one waiting for approval or a cancelled one
 * is skipped, and so is a scheduled one that is more than a minute early. A queued job survives a stop or an edit, so the worker
 * is the last check. Test sends do not depend on the status.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  set: vi.fn(),
  dispatch: vi.fn(),
  release: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: vi.fn() }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: vi.fn() }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: vi.fn() }));
vi.mock('../lib/credit-holds.js', () => ({ releaseHolds: h.release }));
vi.mock('../lib/channel-disconnect.js', () => ({ recordFailedSend: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../queues/index.js', () => ({ channelDispatchQueue: { add: h.dispatch } }));
vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: vi.fn(), spendCredits: vi.fn() }));
vi.mock('../db/index.js', () => {
  const tables = [
    'announcements',
    'channels',
    'channelSpaceAssignments',
    'variants',
    'deliveryLog',
    'platformConnections',
    'orgs',
    'users',
    'whatsappSessions',
    'frequencyLog',
    'partners',
    'announcementAcks',
    'spaces',
    'orgEmailDomains',
  ];
  return {
    createDb: vi.fn(() => ({
      query: Object.fromEntries(tables.map((t) => [t, { findFirst: h.findFirst, findMany: h.findMany }])),
      update: vi.fn(() => ({ set: h.set })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0, channelId: 'ch-1' }]) })),
      })),
    })),
    getSystemSetting: vi.fn().mockResolvedValue('9'),
    ...Object.fromEntries(tables.map((t) => [t, {}])),
  };
});

import { processAnnouncement } from '../processors/announcement.js';

const channel = {
  id: 'ch-1',
  platform: 'slack',
  env: 'live',
  externalId: 'C1',
  platformConnectionId: 'pc-1',
  partnerId: null,
};

/** A local-time send fans out to channel jobs, which makes "did it start sending?" visible without a real platform. */
function arrange(status: string, sendAt: Date | null) {
  const announcement = {
    id: 'ann-1',
    orgId: 'org-1',
    spaceId: 'sp-1',
    status,
    sendAt,
    localTimeSend: true,
    trackLinks: false,
    requestAck: false,
  };
  h.findFirst.mockResolvedValue(announcement);
  h.findMany.mockResolvedValueOnce([{ channelId: 'ch-1' }]).mockResolvedValueOnce([channel]);
}

const started = () => h.dispatch.mock.calls.length > 0;

beforeEach(() => {
  vi.resetAllMocks();
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.dispatch.mockResolvedValue(undefined);
});

describe('which announcements a live send goes out for', () => {
  it.each(['cancelled', 'draft', 'pending_approval'])('skips a %s announcement', async (status) => {
    arrange(status, null);
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' });
    expect(started()).toBe(false);
    expect(h.release).not.toHaveBeenCalled();
  });

  it('skips a scheduled announcement that is more than a minute early', async () => {
    arrange('scheduled', new Date(Date.now() + 10 * 60_000));
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' });
    expect(started()).toBe(false);
  });

  it('sends a scheduled announcement whose time has come', async () => {
    arrange('scheduled', new Date(Date.now() - 1000));
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' });
    expect(started()).toBe(true);
  });

  it('stops when the message was stopped just after the check', async () => {
    arrange('scheduled', new Date(Date.now() - 1000));
    h.set.mockReturnValue({
      where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([]) })),
    });
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' });
    expect(started()).toBe(false);
    expect(h.release).not.toHaveBeenCalled();
  });

  it('sends one that is already sending', async () => {
    arrange('sending', null);
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' });
    expect(started()).toBe(true);
  });

  it('does not look at the status for a test send', async () => {
    arrange('draft', null);
    h.findMany.mockReset();
    h.findMany.mockResolvedValueOnce([{ channelId: 'ch-1' }]).mockResolvedValueOnce([{ ...channel, env: 'test' }]);
    await processAnnouncement({ announcementId: 'ann-1', env: 'test' });
    expect(h.findMany).toHaveBeenCalled();
  });
});
