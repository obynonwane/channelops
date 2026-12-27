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

// The api runs the same file (api/src/__tests__/email-provider-send-cases.test.ts): the two copies must make the same request.
describe('the worker Resend adapter makes the request the shared cases name', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    const result = await createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).send(c.message);
    expect(result.messageId).toBe('m1');
    const [url, init] = fetchMock.mock.calls[0] as [
      string,
      { method: string; headers: Record<string, string>; body: string },
    ];
    expect(url).toBe(c.resend.url);
    expect(init.method).toBe(c.resend.method);
    expect(init.headers['Authorization']).toBe('Bearer re_test');
    expect(JSON.parse(init.body)).toEqual(c.resend.body);
  });

  it('uses the key given for this send, and says there is no key rather than sending without one', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    const provider = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await provider.send(cases[0]!.message, { apiKey: 're_customer' });
    expect((fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }).headers['Authorization']).toBe(
      'Bearer re_customer',
    );
    vi.stubEnv('RESEND_API_KEY', '');
    fetchMock.mockClear();
    await expect(provider.send(cases[0]!.message)).rejects.toThrow(/RESEND_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports the provider status and message when a send is refused', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => 'bad address' });
    await expect(
      createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).send(cases[0]!.message),
    ).rejects.toThrow(/422/);
  });
});
