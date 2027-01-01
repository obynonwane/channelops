import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const state = vi.hoisted(() => ({
  type: 'both',
  platform: 'slack',
  messageId: '10' as string | null,
  correctedTitle: null as string | null,
  announcementTitle: 'Old title',
  rows: 1,
  update: vi.fn(),
  post: vi.fn(),
  sets: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: class {
    chat = { update: state.update, postMessage: state.post };
  },
}));
vi.mock('../db/index.js', () => {
  const fakeDb = {
    query: {
      correctionLog: {
        findFirst: async () => ({
          id: 'k1',
          announcementId: 'a1',
          correctedSource: 'Fixed **date** see [docs](https://d.test)',
          correctionType: state.type,
          correctedTitle: state.correctedTitle,
        }),
      },
      announcements: {
        findFirst: async () => ({
          id: 'a1',
          orgId: 'o1',
          title: state.announcementTitle,
          source: 'old',
          requestAck: false,
        }),
      },
      deliveryLog: {
        findMany: async () =>
          Array.from({ length: state.rows }, () => ({ channelId: 'c1', messageId: state.messageId, messageIds: null })),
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
      variants: { findMany: async () => [{ id: 'v1', payload: { title: 'Old title', text: 'x' } }] },
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fakeDb),
    update: () => ({
      set: (values: unknown) => {
        state.sets(values);
        return { where: async () => undefined };
      },
    }),
  };
  return {
    createDb: () => fakeDb,
    announcements: {},
    orgs: {},
    variants: {},
    channels: {},
    deliveryLog: {},
    platformConnections: {},
    correctionLog: {},
    announcementAcks: {},
    decryptSecret: (v: string) => v,
  };
});
vi.mock('../lib/safe-fetch.js', () => ({ safeFetch: (...args: unknown[]) => mockFetch(...args) }));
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
  state.correctedTitle = null;
  state.announcementTitle = 'Old title';
  state.rows = 1;
  state.sets.mockReset();
});

describe('correction dispatch', () => {
  it('edits Slack in place with Slack formatting and sends no new message', async () => {
    await run();
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({ ts: '10', text: '*Old title*\n\nFixed *date* see <https://d.test|docs>' }),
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
  describe('the title in a correction', () => {
    it('keeps the title when Slack is edited', async () => {
      await run();
      expect(state.update).toHaveBeenCalledWith(
        expect.objectContaining({ text: '*Old title*\n\nFixed *date* see <https://d.test|docs>' }),
      );
    });

    it('shows the corrected title when Slack is edited', async () => {
      state.correctedTitle = 'New title';
      await run();
      expect(state.update).toHaveBeenCalledWith(
        expect.objectContaining({ text: '*New title*\n\nFixed *date* see <https://d.test|docs>' }),
      );
    });

    it.each([
      ['mattermost', '#### New title\n\nFixed **date** see [docs](https://d.test)'],
      ['rocketchat', '**New title**\n\nFixed **date** see [docs](https://d.test)'],
      ['google_chat', '*New title*\n\nFixed **date** see [docs](https://d.test)'],
      ['teams', '**New title**\n\nFixed **date** see [docs](https://d.test)'],
    ])('puts the corrected title above the text when %s is edited', async (platform, expected) => {
      state.platform = platform;
      state.correctedTitle = 'New title';
      mockFetch.mockResolvedValue({ ok: true, status: 200 });
      await run();
      const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      const sent = JSON.parse(init.body as string) as Record<string, unknown>;
      expect(JSON.stringify(sent)).toContain(JSON.stringify(expected).slice(1, -1));
    });

    it('sets the Discord embed title only when the title changed', async () => {
      state.platform = 'discord';
      state.correctedTitle = 'New title';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ embeds: [{ title: 'Old title' }] }),
      });
      mockFetch.mockResolvedValueOnce({ ok: true });
      await run();
      const [, init] = mockFetch.mock.calls[1] as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toEqual({
        embeds: [expect.objectContaining({ title: 'New title' })],
      });
    });

    it('uses the corrected title for a new message on Slack and Discord', async () => {
      state.type = 'follow_up';
      state.correctedTitle = 'New title';
      await run();
      expect(state.post).toHaveBeenCalledWith(
        expect.objectContaining({ text: '*Correction: New title*\n\nFixed *date* see <https://d.test|docs>' }),
      );
      state.platform = 'discord';
      await run();
      expect(sendDiscordMessage).toHaveBeenCalledWith(
        expect.anything(),
        'CH',
        expect.objectContaining({ title: 'Correction: New title' }),
      );
    });
  });
  it('saves the corrected title only after the channels are done', async () => {
    state.correctedTitle = 'New title';
    await run();
    expect(state.sets).toHaveBeenCalledWith({ title: 'New title' });
    expect(state.sets).toHaveBeenCalledWith({ payload: { title: 'New title', text: 'x' } });
    const edited = state.update.mock.invocationCallOrder[0]!;
    const saved = state.sets.mock.invocationCallOrder[0]!;
    expect(saved).toBeGreaterThan(edited);
  });

  it('leaves the saved titles alone when the title was not changed', async () => {
    await run();
    expect(state.sets).not.toHaveBeenCalledWith({ title: expect.anything() });
  });
  it('leaves the title line out of an edit when the sent title has per-partner variables', async () => {
    state.announcementTitle = 'Hello {{name}}';
    await run();
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Fixed *date* see <https://d.test|docs>' }),
    );
  });

  it('saves the corrected title when some channels took it and another failed', async () => {
    state.correctedTitle = 'New title';
    state.rows = 2;
    state.update.mockReset().mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('boom'));
    await run();
    expect(state.sets).toHaveBeenCalledWith({ title: 'New title' });
  });

  it('keeps the saved title when no channel took the correction', async () => {
    state.correctedTitle = 'New title';
    state.update.mockRejectedValue(new Error('boom'));
    await run();
    expect(state.sets).not.toHaveBeenCalledWith({ title: 'New title' });
  });
});
