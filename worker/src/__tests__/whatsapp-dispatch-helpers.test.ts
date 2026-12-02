import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({ deliveryLog: {} }));
vi.mock('drizzle-orm', () => ({ and: vi.fn(), eq: vi.fn() }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { handleExpiredWhatsAppSession } from '../processors/announcement.js';
import { sendWhatsAppMediaMessage } from '../processors/channel-dispatch.js';

function fakeDb() {
  const where = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn(() => ({ where }));
  return { db: { update: vi.fn(() => ({ set })) }, set };
}

function ctx(fallbackTemplateId: string | null) {
  return {
    session: { fallbackTemplateId },
    conn: { meta: { phoneNumberId: 'pn-1' } },
    channel: { id: 'ch-1', externalId: '15551234' },
    payload: { title: 'Holiday hours' },
    encryptedToken: 'tok',
    announcementId: 'ann-1',
  } as unknown as Parameters<typeof handleExpiredWhatsAppSession>[1];
}

describe('handleExpiredWhatsAppSession', () => {
  beforeEach(() => vi.clearAllMocks());

  it('marks the delivery failed when there is no fallback template', async () => {
    const { db, set } = fakeDb();
    await handleExpiredWhatsAppSession(db as never, ctx(null));
    expect(mockFetch).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('sends the fallback template and marks the delivery sent', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) });
    const { db, set } = fakeDb();
    await handleExpiredWhatsAppSession(db as never, ctx('tmpl_1'));
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/pn-1/messages');
    const body = JSON.parse(String(init.body)) as { template: { name: string }; to: string };
    expect(body.template.name).toBe('tmpl_1');
    expect(body.to).toBe('15551234');
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', messageId: 'wamid.1' }));
  });

  it('throws when WhatsApp refuses the template, leaving the delivery untouched', async () => {
    mockFetch.mockResolvedValue({ ok: false, text: async () => 'bad template' });
    const { db, set } = fakeDb();
    await expect(handleExpiredWhatsAppSession(db as never, ctx('tmpl_1'))).rejects.toThrow('bad template');
    expect(set).not.toHaveBeenCalled();
  });
});

describe('sendWhatsAppMediaMessage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true });
  });

  it('sends a picture as an image and anything else as a document', async () => {
    await sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 't', to: '1', url: 'https://x.test/a.PNG' });
    await sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 't', to: '1', url: 'https://x.test/a.pdf' });
    const types = mockFetch.mock.calls.map(
      (c) => (JSON.parse(String((c[1] as RequestInit).body)) as { type: string }).type,
    );
    expect(types).toEqual(['image', 'document']);
  });

  it('does not throw when the request fails', async () => {
    mockFetch.mockRejectedValue(new Error('network'));
    await expect(
      sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 't', to: '1', url: 'https://x.test/a.pdf' }),
    ).resolves.toBeUndefined();
  });
});
