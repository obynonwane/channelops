import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({
  deliveryLog: { id: 'id', status: 'status', announcementId: 'a', channelId: 'c' },
  whatsappSessions: { channelId: 'channelId' },
  whatsappTemplates: {},
  decryptSecret: (s: string) => s,
}));
vi.mock('drizzle-orm', () => ({ and: (...a: unknown[]) => a, eq: (...a: unknown[]) => a }));

const h = vi.hoisted(() => ({
  text: vi.fn(),
  template: vi.fn(),
  media: vi.fn(),
}));
vi.mock('../senders/whatsapp.js', () => ({
  sendWhatsAppMessage: h.text,
  sendWhatsAppTemplate: h.template,
  sendWhatsAppMediaMessage: h.media,
}));

import { sendWhatsAppCloud, type CloudSend } from '../processors/whatsapp-cloud-send.js';

type Fake = {
  session?: { sessionExpiresAt: Date | null } | null;
  template?: { templateName: string; language: string } | null;
  claimed?: number;
  delivery?: { status: string } | null;
};

function scenario(fake: Fake) {
  const sets: unknown[] = [];
  const returning = vi.fn().mockResolvedValue(Array.from({ length: fake.claimed ?? 0 }, () => ({ id: 'd' })));
  const db = {
    query: {
      whatsappSessions: { findFirst: vi.fn().mockResolvedValue(fake.session ?? null) },
      whatsappTemplates: { findFirst: vi.fn().mockResolvedValue(fake.template ?? null) },
      deliveryLog: { findFirst: vi.fn().mockResolvedValue(fake.delivery ?? null) },
    },
    update: vi.fn(() => ({
      set: vi.fn((v: unknown) => {
        sets.push(v);
        return { where: vi.fn(() => Object.assign(Promise.resolve([]), { returning })) };
      }),
    })),
  };
  const pay = vi.fn().mockResolvedValue(undefined);
  const send: CloudSend = {
    db: db as never,
    orgId: 'org-1',
    announcementId: 'ann-1',
    channel: { id: 'ch-1', externalId: '+447700900001' },
    connectionId: 'pc-1',
    phoneNumberId: 'P1',
    encryptedToken: 'tok',
    payload: { title: 'Q4 #1 update\nnow', text: 'Body', attachmentUrls: [] },
    orgName: 'Acme',
    senderName: 'Acme Ltd',
    resume: false,
    pay,
  };
  return { send, sets, pay };
}

const open = { sessionExpiresAt: new Date(Date.now() + 3_600_000) };
const approved = { templateName: 'channelops_announcement_notice', language: 'en_US' };

beforeEach(() => {
  vi.clearAllMocks();
  h.text.mockResolvedValue({ messageId: 'wamid.T' });
  h.template.mockResolvedValue({ messageId: 'wamid.N' });
});

describe('inside the 24 hour window', () => {
  it('pays once and sends the full text with the first attachment', async () => {
    const { send, pay } = scenario({ session: open });
    send.payload.attachmentUrls = ['https://r2.test/a.pdf'];
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'sent', messageId: 'wamid.T' });
    expect(pay).toHaveBeenCalledTimes(1);
    expect(h.text).toHaveBeenCalledWith('tok', 'P1', '+447700900001', send.payload, 'Acme');
    expect(h.media).toHaveBeenCalledWith(expect.objectContaining({ token: 'tok', url: 'https://r2.test/a.pdf' }));
    expect(h.template).not.toHaveBeenCalled();
  });
});

describe('outside the window', () => {
  it('sends the approved notice with the sender and a one-line title, and waits', async () => {
    const { send, pay } = scenario({ session: { sessionExpiresAt: new Date(Date.now() - 1000) }, template: approved });
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'waiting', messageId: 'wamid.N' });
    expect(pay).toHaveBeenCalledTimes(1);
    expect(h.template).toHaveBeenCalledWith('tok', 'P1', '+447700900001', {
      name: 'channelops_announcement_notice',
      language: 'en_US',
      sender: 'Acme Ltd',
      title: 'Q4 1 update now',
    });
    expect(h.text).not.toHaveBeenCalled();
  });

  it('treats a number that never wrote as outside the window', async () => {
    const { send } = scenario({ session: null, template: approved });
    expect((await sendWhatsAppCloud(send)).kind).toBe('waiting');
  });

  it('fails the delivery in plain words, without paying, when no notice is approved', async () => {
    const { send, sets, pay } = scenario({ session: null, template: null });
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'done' });
    expect(pay).not.toHaveBeenCalled();
    expect(sets[0]).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('approved notification message'),
    });
    expect(h.template).not.toHaveBeenCalled();
  });
});

describe('a reply job', () => {
  it('claims the waiting delivery, sends the full text and does not pay again', async () => {
    const { send, sets, pay } = scenario({ claimed: 1 });
    send.resume = true;
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'sent', messageId: 'wamid.T' });
    expect(sets[0]).toEqual({ status: 'pending' });
    expect(pay).not.toHaveBeenCalled();
    expect(h.template).not.toHaveBeenCalled();
  });

  it('sends nothing when another reply job already took the delivery', async () => {
    const { send } = scenario({ claimed: 0, delivery: { status: 'sent' } });
    send.resume = true;
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'done' });
    expect(h.text).not.toHaveBeenCalled();
  });

  it('leaves a delivery another reply job already took, so the text is not sent twice', async () => {
    const { send } = scenario({ claimed: 0, delivery: { status: 'pending' } });
    send.resume = true;
    expect(await sendWhatsAppCloud(send)).toEqual({ kind: 'done' });
    expect(h.text).not.toHaveBeenCalled();
  });
});
