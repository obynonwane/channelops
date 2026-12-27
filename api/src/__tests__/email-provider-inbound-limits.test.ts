import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createResendProvider } from '../services/email-providers/resend.js';
import {
  AttachmentTooLargeError,
  InvalidPayloadError,
  MAX_ATTACHMENT_BYTES,
} from '../services/email-providers/provider.js';

const SECRET = 'whsec-limits-test';

function signed(rawBody: string): { rawBody: string; headers: Record<string, string> } {
  const id = 'msg_1';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', SECRET).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
  return { rawBody, headers: { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` } };
}

function answers(meta: Record<string, unknown>, file?: { length?: string; bytes?: Buffer }) {
  return vi.fn(async (url: string) => {
    if (url.startsWith('https://api.resend.com')) {
      return { ok: true, status: 200, json: async () => meta, text: async () => JSON.stringify(meta) };
    }
    const bytes = file?.bytes ?? Buffer.from('x');
    return {
      ok: true,
      status: 200,
      headers: new Headers(file?.length ? { 'content-length': file.length } : {}),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
  });
}

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('RESEND_WEBHOOK_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());

describe('resend receiving limits', () => {
  it('refuses an attachment whose announced size is over the limit before downloading it', async () => {
    const fetchMock = answers({ download_url: 'https://cdn.resend.app/a', size: MAX_ATTACHMENT_BYTES + 1 });
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(provider.inbound!.downloadAttachment('m1', 'a1')).rejects.toThrow(AttachmentTooLargeError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a download whose content-length is over the limit', async () => {
    const fetchMock = answers(
      { download_url: 'https://cdn.resend.app/a', size: 10 },
      { length: String(MAX_ATTACHMENT_BYTES + 1) },
    );
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(provider.inbound!.downloadAttachment('m1', 'a1')).rejects.toThrow(AttachmentTooLargeError);
  });

  it('refuses a body larger than the limit even when it announced nothing', async () => {
    const fetchMock = answers(
      { download_url: 'https://cdn.resend.app/a' },
      { bytes: Buffer.alloc(MAX_ATTACHMENT_BYTES + 1) },
    );
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(provider.inbound!.downloadAttachment('m1', 'a1')).rejects.toThrow(AttachmentTooLargeError);
  });

  it('refuses a download address that is not https', async () => {
    const fetchMock = answers({ download_url: 'http://cdn.resend.app/a', size: 10 });
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(provider.inbound!.downloadAttachment('m1', 'a1')).rejects.toThrow('not https');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('downloads an attachment inside the limit', async () => {
    const fetchMock = answers({ download_url: 'https://cdn.resend.app/a', size: 3 }, { bytes: Buffer.from('abc') });
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    expect((await provider.inbound!.downloadAttachment('m1', 'a1')).toString()).toBe('abc');
  });

  it.each(['null', '"text"', '[1]'])('answers a signed body of %s as an invalid payload, not a crash', (body) => {
    const provider = createResendProvider();
    expect(() => provider.inbound!.parse(signed(body))).toThrow(InvalidPayloadError);
    expect(() => provider.events!.parse(signed(body))).toThrow(InvalidPayloadError);
  });
});
