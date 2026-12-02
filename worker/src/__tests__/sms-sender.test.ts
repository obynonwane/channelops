import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendSmsMessage } from '../senders/sms.js';

function twilioSuccess(sid = 'SM123') {
  return {
    ok: true,
    json: async () => ({ sid }),
  };
}

describe('SMS sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(twilioSuccess());
  });

  it('sends to Twilio and returns SID as messageId', async () => {
    const result = await sendSmsMessage(
      { accountSid: 'AC123', encryptedAuthToken: 'enc:AUTHTOKEN', fromNumber: '+15550001111' },
      '+15559998888',
      {
        title: 'Hi',
        text: 'Body',
      },
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('AC123/Messages.json');
    expect(result.messageId).toBe('SM123');
  });

  it('uses Basic auth with accountSid:decryptedToken', async () => {
    await sendSmsMessage({ accountSid: 'AC123', encryptedAuthToken: 'enc:MYTOKEN', fromNumber: '+1555' }, '+1444', {
      title: '',
      text: 'Hi',
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const authHeader = (init.headers as Record<string, string>)['Authorization']!;
    const decoded = Buffer.from(authHeader.replace('Basic ', ''), 'base64').toString();
    expect(decoded).toBe('AC123:MYTOKEN');
  });

  it('combines title and text in message body', async () => {
    await sendSmsMessage({ accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' }, '+1444', {
      title: 'Update',
      text: 'Details here',
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('Body')).toContain('Update');
    expect(params.get('Body')).toContain('Details here');
  });

  it('prefixes org name when provided', async () => {
    await sendSmsMessage(
      { accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' },
      '+1444',
      { title: '', text: 'Hello' },
      { orgName: 'Acme' },
    );
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('Body')).toContain('[Acme]');
  });

  it('uses alpha sender ID for non-US numbers when provided', async () => {
    await sendSmsMessage(
      { accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' },
      '+447700900000',
      { title: '', text: 'Hi' },
      { alphaSenderId: 'ACME' },
    );
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('From')).toBe('ACME');
  });

  it('ignores alpha sender ID for US numbers (+1)', async () => {
    await sendSmsMessage(
      { accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+15550001111' },
      '+15559998888',
      { title: '', text: 'Hi' },
      { alphaSenderId: 'ACME' },
    );
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('From')).toBe('+15550001111');
  });

  it('appends attachment URLs in message body', async () => {
    await sendSmsMessage({ accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' }, '+1444', {
      title: '',
      text: 'See files',
      attachmentUrls: ['https://r2.example.com/doc.pdf'],
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('Body')).toContain('https://r2.example.com/doc.pdf');
  });

  it('truncates body to 1600 chars', async () => {
    const longText = 'x'.repeat(2000);
    await sendSmsMessage({ accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' }, '+1444', {
      title: '',
      text: longText,
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const params = new URLSearchParams(init.body as string);
    expect(params.get('Body')!.length).toBeLessThanOrEqual(1600);
  });

  it('throws on Twilio error response', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'Invalid To phone number' }),
      text: async () => 'Invalid To',
    });
    await expect(
      sendSmsMessage({ accountSid: 'AC', encryptedAuthToken: 'enc:T', fromNumber: '+1555' }, 'BAD', {
        title: '',
        text: 'Hi',
      }),
    ).rejects.toThrow('400');
  });
});
