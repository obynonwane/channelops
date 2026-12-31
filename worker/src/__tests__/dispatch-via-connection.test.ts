import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFindFirst, mockUpdate, mockInsert, mockTx, rows } = vi.hoisted(() => {
  const rows = vi.fn();
  const mockFindFirst = vi.fn();
  const mockUpdate = vi.fn();
  const mockInsert = vi.fn();
  const mockTx = vi.fn();
  return { mockFindFirst, mockUpdate, mockInsert, mockTx, rows };
});

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: {
      announcements: { findFirst: mockFindFirst },
      orgs: { findFirst: mockFindFirst },
      channels: { findFirst: mockFindFirst },
      channelHealth: { findFirst: mockFindFirst },
      variants: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockFindFirst },
      partners: { findFirst: mockFindFirst },
      announcementLangVariants: { findFirst: mockFindFirst },
      spaces: { findFirst: mockFindFirst },
      users: { findFirst: mockFindFirst },
      brandedReachSubscriptions: { findFirst: mockFindFirst },
      blockList: { findFirst: mockFindFirst },
      smsNumbers: { findFirst: mockFindFirst },
      partnerFieldDefinitions: { findMany: vi.fn().mockResolvedValue([]) },
      partnerCustomFields: { findMany: vi.fn().mockResolvedValue([]) },
    },
    update: mockUpdate,
    insert: mockInsert,
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => rows()) })) })),
    transaction: mockTx,
  })),
  announcements: {},
  orgs: {},
  channels: {},
  channelHealth: {},
  variants: {},
  platformConnections: {},
  partners: {},
  announcementLangVariants: {},
  spaces: {},
  users: {},
  brandedReachSubscriptions: {},
  blockList: {},
  smsNumbers: {},
  deliveryLog: {},
  frequencyLog: {},
  whatsappSessions: {},
  whatsappTemplates: {},
  partnerFieldDefinitions: {},
  partnerCustomFields: {},
  connectionBrandings: {},
  channelConnections: {},
  decryptSecret: vi.fn((s: string) => s),
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';
import { clearLookCache } from '../lib/via-connection.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: null,
  createdBy: null,
  sendAt: null,
  status: 'approved',
  attachmentUrls: [],
  viaConnections: { telegram: 'pc-2' } as Record<string, string>,
};
const org = {
  name: 'TestOrg',
  displayName: 'Test Org',
  logoUrl: null,
  emailFromName: null,
  emergencyStopActive: false,
};
const channel = {
  id: 'ch-1',
  orgId: 'org-1',
  platformConnectionId: 'pc-1',
  platform: 'telegram',
  env: 'live',
  externalId: '-100',
  partnerId: null,
};
const variant = { announcementId: 'ann-1', platform: 'telegram', payload: { title: 'Hello', text: 'World' } };
const secondBot = {
  id: 'pc-2',
  orgId: 'org-1',
  platform: 'telegram',
  status: 'active',
  meta: { sharedBot: false, token: '123:abc' },
};

const deliverySet = vi.fn();
const stored = vi.fn();
const asks = vi.fn();

function answerTelegram(body: unknown) {
  asks.mockResolvedValue({ json: () => Promise.resolve(body) });
  vi.stubGlobal('fetch', asks);
}

function setup(ann: typeof announcement, conn: unknown) {
  const found = [ann, org, channel, null, variant, conn];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(found[i++] ?? null));
}

beforeEach(() => {
  clearLookCache();
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
  stored.mockResolvedValue([]);
  mockInsert.mockReturnValue({ values: vi.fn(() => ({ onConflictDoUpdate: stored })) });
  rows.mockImplementation(() => Object.assign(Promise.resolve([]), { limit: () => Promise.resolve([]) }));
});

describe('channel-dispatch — through a chosen bot', () => {
  it('fails the channel in plain words when the chosen bot is not in the group, asking with that bot token', async () => {
    answerTelegram({ ok: false, error_code: 400, description: 'Bad Request: chat not found' });
    setup(announcement, secondBot);

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(asks.mock.calls[0]?.[0]).toBe('https://api.telegram.org/bot123:abc/getChatMember');
    expect(JSON.parse(asks.mock.calls[0]?.[1].body)).toEqual({ chat_id: '-100', user_id: 123 });
    expect(deliverySet).toHaveBeenCalledWith({
      status: 'failed',
      error: 'The bot is not in this group. Add it there, then try again.',
    });
    expect(stored).toHaveBeenCalled();
  });

  it('sends when Telegram cannot say, because only a definite "no" stops a send', async () => {
    answerTelegram({ ok: false, error_code: 500, description: 'Internal error' });
    setup(announcement, secondBot);

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' }).catch(() => undefined);

    expect(asks.mock.calls.some((c) => String(c[0]).endsWith('/sendMessage'))).toBe(true);
    expect(deliverySet).not.toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('not in this group') }),
    );
  });

  it('sends when Telegram answers ok without saying who the member is', async () => {
    answerTelegram({ ok: true });
    setup(announcement, secondBot);
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' }).catch(() => undefined);
    expect(deliverySet).not.toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('not in this group') }),
    );
  });

  it('refuses a chosen bot of another organisation', async () => {
    answerTelegram({ ok: true, result: { status: 'member' } });
    setup(announcement, { ...secondBot, orgId: 'org-2' });

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    expect(asks).not.toHaveBeenCalled();
  });

  it('does not ask Telegram when no bot was chosen', async () => {
    answerTelegram({ ok: false, error_code: 400, description: 'chat not found' });
    setup({ ...announcement, viaConnections: {} }, { ...secondBot, id: 'pc-1' });

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' }).catch(() => undefined);

    expect(asks.mock.calls.some((c) => String(c[0]).includes('getChatMember'))).toBe(false);
  });

  it('fails a Slack channel the chosen app is not in, asking Slack with that app token', async () => {
    answerTelegram({ ok: true, channel: { is_member: false, is_private: true } });
    const found = [
      { ...announcement, viaConnections: { slack: 'pc-2' } },
      org,
      { ...channel, platform: 'slack', externalId: 'C1' },
      null,
      { ...variant, platform: 'slack' },
      { ...secondBot, platform: 'slack', meta: { ownApp: true, token: 'xoxb-own' } },
    ];
    rows.mockImplementation(() =>
      Object.assign(Promise.resolve([]), { limit: () => Promise.resolve([{ presence: 'unknown', checkedAt: null }]) }),
    );
    let n = 0;
    mockFindFirst.mockImplementation(() => Promise.resolve(found[n++] ?? null));

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(asks.mock.calls[0]?.[0]).toBe('https://slack.com/api/conversations.info?channel=C1');
    expect(asks.mock.calls[0]?.[1].headers.Authorization).toBe('Bearer xoxb-own');
    expect(deliverySet).toHaveBeenCalledWith({
      status: 'failed',
      error: 'The bot is not in this group. Add it there, then try again.',
    });
  });

  it('refuses a Slack app that was never linked to the channel even when Slack cannot say', async () => {
    answerTelegram({ ok: false, error: 'ratelimited' });
    const found = [
      { ...announcement, viaConnections: { slack: 'pc-2' } },
      org,
      { ...channel, platform: 'slack', externalId: 'C1' },
      null,
      { ...variant, platform: 'slack' },
      { ...secondBot, platform: 'slack', meta: { ownApp: true, token: 'xoxb-own' } },
    ];
    let n = 0;
    mockFindFirst.mockImplementation(() => Promise.resolve(found[n++] ?? null));

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    expect(asks.mock.calls.some((c) => String(c[0]).includes('chat.postMessage'))).toBe(false);
  });
});

describe('channel-dispatch — whose name the message carries', () => {
  const sentText = () => {
    const send = asks.mock.calls.find((c) => String(c[0]).endsWith('/sendMessage'));
    return String(JSON.parse(send?.[1].body ?? '{}').text ?? '');
  };

  it('sends through an own bot without the organisation name', async () => {
    answerTelegram({ ok: true, result: { status: 'member', message_id: 7 } });
    setup(announcement, secondBot);
    rows.mockImplementation(() => Object.assign(Promise.resolve([]), { limit: () => Promise.resolve([]) }));

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(sentText()).not.toBe('');
    expect(sentText()).not.toContain('Test Org');
  });

  it('sends through the shared bot under the organisation name', async () => {
    answerTelegram({ ok: true, result: { status: 'member', message_id: 7 } });
    setup(
      { ...announcement, viaConnections: {} },
      { ...secondBot, id: 'pc-1', meta: { sharedBot: true, showNameLine: true } },
    );

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(sentText()).toContain('Test Org');
  });
});
