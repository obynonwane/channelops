import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const state = vi.hoisted(() => ({
  correctionType: 'edit',
  corrected: 'short fix',
  org: 'Acme' as string | null,
  title: 'Maintenance <window>',
  source: 'x'.repeat(9000),
  row: { channelId: 'c1', messageId: '10', messageIds: ['10', '11', '12'] as string[] | null },
  acks: vi.fn(),
  updates: [] as unknown[],
}));

vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      correctionLog: {
        findFirst: async () => ({
          id: 'k1',
          announcementId: 'a1',
          correctedSource: state.corrected,
          correctionType: state.correctionType,
        }),
      },
      announcements: {
        findFirst: async () => ({
          id: 'a1',
          orgId: 'o1',
          title: 'Stored title',
          source: state.source,
          requestAck: true,
        }),
      },
      orgs: { findFirst: async () => ({ displayName: state.org }) },
      variants: { findFirst: async () => ({ payload: { title: state.title, text: 'x' } }) },
      deliveryLog: { findMany: async () => [state.row] },
      channels: {
        findFirst: async () => ({
          id: 'c1',
          platform: 'telegram',
          externalId: '-100',
          platformConnectionId: 'pc',
          partnerId: 'p1',
        }),
      },
      platformConnections: { findFirst: async () => ({ meta: { showNameLine: true } }) },
      announcementAcks: { findFirst: state.acks },
    },
    update: () => ({ set: (v: unknown) => ({ where: async () => state.updates.push(v) }) }),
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
vi.mock('../lib/telegram-token.js', () => ({ connectionToken: () => null }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: vi.fn(async () => ({ messageId: '99' })) }));

import { processCorrection } from '../processors/correction.js';
import { sendTelegramMessage } from '../senders/telegram.js';

const ok = { ok: true, json: async () => ({ ok: true }) };
const refused = { ok: false, json: async () => ({ ok: false, description: 'Bad Request: message to edit not found' }) };

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'TOK');
  mockFetch.mockReset().mockResolvedValue(ok);
  vi.mocked(sendTelegramMessage).mockClear();
  state.updates.length = 0;
  state.correctionType = 'edit';
  state.corrected = 'short fix';
  state.org = 'Acme';
  state.title = 'Maintenance <window>';
  state.source = 'x'.repeat(9000);
  state.row = { channelId: 'c1', messageId: '10', messageIds: ['10', '11', '12'] };
  state.acks.mockReset().mockResolvedValue({ ackToken: 'tok', status: 'pending' });
});

describe('processCorrection on a Telegram delivery', () => {
  it('sends the correction as a new message when the stored parts do not match the corrected text', async () => {
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('edits in place when the parts match', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(sendTelegramMessage).not.toHaveBeenCalled();
  });

  const editedText = () => JSON.parse(String(mockFetch.mock.calls[0]![1].body)).text as string;

  it('keeps the organisation and title heading when it edits the message', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    await processCorrection({ correctionId: 'k1' });
    expect(editedText()).toBe('<b>Acme</b>\n<b>Maintenance &lt;window&gt;</b>\n\nshort fix');
  });

  it('uses the title that was sent, not the stored one', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    await processCorrection({ correctionId: 'k1' });
    expect(editedText()).not.toContain('Stored title');
  });

  it('sends a new message when the title has a variable the original filled in for this partner', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    state.title = 'Hello {{partner_name}}';
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('edits a delivery with no stored part ids, heading included', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: null };
    state.source = 'short original';
    state.title = '';
    await processCorrection({ correctionId: 'k1' });
    expect(editedText()).toBe('<b>Acme</b>\nshort fix');
  });

  it('leaves out the organisation line when the organisation has no display name', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    state.org = null;
    await processCorrection({ correctionId: 'k1' });
    expect(editedText()).toBe('<b>Maintenance &lt;window&gt;</b>\n\nshort fix');
  });

  it('sends a new message when the heading pushes the corrected text over one message', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    state.corrected = 'z'.repeat(3990);
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('sends the correction as a new message when a long message is left half edited', async () => {
    state.corrected = `${'a'.repeat(3000)}\n\n${'b'.repeat(3000)}`;
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10', '11'] };
    mockFetch.mockResolvedValueOnce(ok).mockResolvedValueOnce(refused);
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('skips the edit and keeps the button when the confirmation state cannot be read', async () => {
    state.row = { channelId: 'c1', messageId: '10', messageIds: ['10'] };
    state.acks.mockRejectedValue(new Error('db down'));
    await processCorrection({ correctionId: 'k1' });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(sendTelegramMessage).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(1);
  });
});
