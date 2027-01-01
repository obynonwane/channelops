import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const state = vi.hoisted(() => ({
  type: 'both',
  platform: 'slack',
  messageId: '10' as string | null,
  update: vi.fn(),
  post: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: class {
    chat = { update: state.update, postMessage: state.post };
  },
}));
vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      correctionLog: {
        findFirst: async () => ({
          id: 'k1',
          announcementId: 'a1',
          correctedSource: 'Fixed **date** see [docs](https://d.test)',
          correctionType: state.type,
        }),
      },
      announcements: { findFirst: async () => ({ id: 'a1', orgId: 'o1', source: 'old', requestAck: false }) },
      deliveryLog: {
        findMany: async () => [{ channelId: 'c1', messageId: state.messageId, messageIds: null }],
      },
      channels: {
        findFirst: async () => ({
          id: 'c1',
          platform: state.platform,
          externalId: 'CH',
          platformConnectionId: 'pc',
          partnerId: null,
        }),
      },
      platformConnections: { findFirst: async () => ({ meta: {} }) },
    },
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  }),
  announcements: {},
  orgs: {},
  variants: {},
  channels: {},
  deliveryLog: {},
  platformConnections: {},
  correctionLog: {},
  announcementAcks: {},
  decryptSecret: (v: string) => v,
}));
vi.mock('../lib/telegram-token.js', () => ({ connectionToken: () => 'tok' }));
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false, READ_ONLY_FAILED_REASON: 'x' }));
vi.mock('../lib/channel-disconnect.js', () => ({ noteDeadChannel: async () => undefined }));
vi.mock('../senders/discord.js', async (original) => ({
  ...(await original<typeof import('../senders/discord.js')>()),
  sendDiscordMessage: vi.fn(async () => ({ messageId: 'n' })),
}));

import { processCorrection } from '../processors/correction.js';
import { sendDiscordMessage } from '../senders/discord.js';

const run = () => processCorrection({ correctionId: 'k1' });

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  mockFetch.mockReset();
  state.update.mockReset().mockResolvedValue({ ok: true });
  state.post.mockReset().mockResolvedValue({ ok: true });
  vi.mocked(sendDiscordMessage).mockClear();
  state.type = 'both';
  state.platform = 'slack';
  state.messageId = '10';
});

describe('correction dispatch', () => {
  it('edits Slack in place with Slack formatting and sends no new message', async () => {
    await run();
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({ ts: '10', text: 'Fixed *date* see <https://d.test|docs>' }),
    );
    expect(state.post).not.toHaveBeenCalled();
  });

  it('sends a formatted follow-up to Slack when only a new message is asked for', async () => {
    state.type = 'follow_up';
    await run();
    expect(state.update).not.toHaveBeenCalled();
    expect(state.post).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'CORRECTION: Fixed *date* see <https://d.test|docs>' }),
    );
  });

  it('falls back to a new message on Slack when the id was not stored', async () => {
    state.messageId = null;
    await run();
    expect(state.update).not.toHaveBeenCalled();
    expect(state.post).toHaveBeenCalledTimes(1);
  });

  it('edits the Discord embed and sends no follow-up', async () => {
    state.platform = 'discord';
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ embeds: [{ title: 'T' }] }) });
    mockFetch.mockResolvedValueOnce({ ok: true });
    await run();
    const [, init] = mockFetch.mock.calls[1] as [string, RequestInit];
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({
      embeds: [expect.objectContaining({ title: 'T', description: 'Fixed **date** see [docs](https://d.test)' })],
    });
    expect(sendDiscordMessage).not.toHaveBeenCalled();
  });

  it('sends nothing to a platform that cannot be edited when only an edit is asked for', async () => {
    state.platform = 'whatsapp';
    state.type = 'edit';
    await run();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('sends a new message to a platform that cannot be edited by default', async () => {
    state.platform = 'whatsapp';
    await run();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
