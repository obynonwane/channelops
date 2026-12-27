import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createResendProvider } from '../services/email-providers/resend.js';
import type { OutgoingEmail } from '../services/email-providers/provider.js';

const here = dirname(fileURLToPath(import.meta.url));
const cases = (
  JSON.parse(readFileSync(resolve(here, '../../../tools/fixtures/email-provider-cases.json'), 'utf8')) as {
    send: { name: string; message: OutgoingEmail; resend: { url: string; method: string; body: unknown } }[];
  }
).send;

beforeEach(() => vi.stubEnv('RESEND_API_KEY', 're_test'));
afterEach(() => vi.unstubAllEnvs());

describe('the Resend adapter makes the request the shared cases name', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    await createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).send(c.message);
    const [url, init] = fetchMock.mock.calls[0] as [
      string,
      { method: string; headers: Record<string, string>; body: string },
    ];
    expect(url).toBe(c.resend.url);
    expect(init.method).toBe(c.resend.method);
    expect(init.headers['Authorization']).toBe('Bearer re_test');
    expect(JSON.parse(init.body)).toEqual(c.resend.body);
  });

  it('uses the key given for this send instead of the platform key', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    await createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).send(cases[0]!.message, {
      apiKey: 're_customer',
    });
    expect((fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }).headers['Authorization']).toBe(
      'Bearer re_customer',
    );
  });

  it('says there is no key rather than sending without one', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const fetchMock = vi.fn();
    await expect(
      createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).send(cases[0]!.message),
    ).rejects.toThrow(/RESEND_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
