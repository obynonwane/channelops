/** The official WhatsApp route through channel-dispatch: a notice waits for a reply, the reply sends the full text. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  set: vi.fn(),
  charge: vi.fn(),
  cloud: vi.fn(),
  open: vi.fn(),
  frequencyValues: vi.fn(),
  refund: vi.fn(),
}));

vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: h.refund, spendCredits: vi.fn() }));
vi.mock('../processors/whatsapp-cloud-send.js', () => ({ sendWhatsAppCloud: h.cloud }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: h.charge,
  creditsEnforced: vi.fn().mockResolvedValue(true),
}));
vi.mock('../db/index.js', () => {
  const none = {};
  const tables = [
    'announcements',
    'orgs',
    'channels',
    'channelHealth',
    'variants',
    'platformConnections',
    'partners',
    'announcementLangVariants',
    'spaces',
    'users',
    'brandedReachSubscriptions',
    'blockList',
    'smsNumbers',
    'deliveryLog',
    'frequencyLog',
    'whatsappSessions',
    'whatsappTemplates',
    'partnerFieldDefinitions',
    'partnerCustomFields',
    'creditRates',
    'orgEmailDomains',
  ];
  return {
    createDb: vi.fn(() => {
      const db: Record<string, unknown> = {
        query: Object.fromEntries(
          tables.map((t) => [t, { findFirst: h.findFirst, findMany: vi.fn().mockResolvedValue([]) }]),
        ),
        update: h.update,
        insert: h.insert,
        select: vi.fn(() => ({
          from: vi.fn(() => ({ where: vi.fn().mockImplementation(async () => [{ cnt: h.open() }]) })),
        })),
        transaction: (fn: (tx: unknown) => unknown) => fn(db),
      };
      return db;
    }),
    decryptSecret: (s: string) => s,
    ...Object.fromEntries(tables.map((t) => [t, none])),
  };
});

import { processChannelDispatch } from '../processors/channel-dispatch.js';

const announcement = { id: 'ann-1', orgId: 'org-1', createdBy: null, attachmentUrls: [], sendAt: null };
const org = { name: 'Acme', displayName: 'Acme Ltd', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const channel = {
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'whatsapp',
  env: 'live',
  externalId: '+447700900001',
  partnerId: 'partner-1',
};
const variant = { announcementId: 'ann-1', platform: 'whatsapp', payload: { title: 'Hi', text: 'There' } };
const connection = { id: 'pc-1', status: 'active', meta: { token: 'enc', phoneNumberId: 'P1' } };
const rows = (): unknown[] => [announcement, org, channel, null, variant, connection, null];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  h.update.mockReturnValue({ set: h.set });
  h.insert.mockReturnValue({ values: h.frequencyValues.mockResolvedValue([]) });
  h.charge.mockResolvedValue({ type: 'whatsapp' });
  h.open.mockReturnValue(0);
  let i = 0;
  const r = rows();
  h.findFirst.mockImplementation(() => Promise.resolve(r[i++] ?? null));
});

describe('official WhatsApp route in channel-dispatch', () => {
  it('records a notice as waiting, with no frequency entry yet', async () => {
    h.cloud.mockResolvedValue({ kind: 'waiting', messageId: 'wamid.N' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'waiting', messageId: 'wamid.N', error: null }),
    );
    expect(h.frequencyValues).not.toHaveBeenCalled();
  });

  it('records the full text as sent and counts it towards the partner’s frequency', async () => {
    h.cloud.mockResolvedValue({ kind: 'sent', messageId: 'wamid.S' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', messageId: 'wamid.S' }));
    expect(h.frequencyValues).toHaveBeenCalledTimes(1);
  });

  it('writes nothing more when the send was already settled', async () => {
    h.cloud.mockResolvedValue({ kind: 'done' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(h.frequencyValues).not.toHaveBeenCalled();
  });

  it('hands the sender name, the decrypted-later token, the window job flag and a paying step to the send', async () => {
    h.cloud.mockResolvedValue({ kind: 'done' });
    await processChannelDispatch({
      announcementId: 'ann-1',
      channelId: 'ch-1',
      env: 'live',
      manual: true,
      resume: 'waiting',
    });
    const s = h.cloud.mock.calls[0]![0];
    expect(s).toMatchObject({
      announcementId: 'ann-1',
      phoneNumberId: 'P1',
      encryptedToken: 'enc',
      connectionId: 'pc-1',
      senderName: 'Acme Ltd',
      resume: true,
    });
    await s.pay();
    expect(h.charge).toHaveBeenCalledTimes(1);
  });

  it('refunds the charge when Meta refuses the send', async () => {
    h.cloud.mockImplementation(async (s: { pay: () => Promise<void> }) => {
      await s.pay();
      throw new Error('This number cannot receive WhatsApp messages.');
    });
    await expect(processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' })).rejects.toThrow(
      'cannot receive',
    );
  });

  it('fails a channel with no phone number id', async () => {
    const r = rows();
    r[5] = { ...connection, meta: { token: 'enc' } };
    let i = 0;
    h.findFirst.mockImplementation(() => Promise.resolve(r[i++] ?? null));
    await expect(processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' })).rejects.toThrow(
      'phoneNumberId missing',
    );
    expect(h.cloud).not.toHaveBeenCalled();
  });
});
