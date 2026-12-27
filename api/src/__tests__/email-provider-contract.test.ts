import { createHmac } from 'node:crypto';
import { beforeEach, afterEach, vi } from 'vitest';
import { runEmailProviderContract, type EmailProviderHarness } from './helpers/email-provider-contract.js';
import { FakeEmailProvider } from '../services/email-providers/fake.js';
import { createResendProvider } from '../services/email-providers/resend.js';
import type { EmailEvent } from '../services/email-providers/provider.js';

runEmailProviderContract('fake', (): EmailProviderHarness => {
  const provider = new FakeEmailProvider();
  return {
    provider,
    signed: (events) => provider.signed(events),
    unsigned: (events) => ({ ...provider.signed(events), headers: { 'x-fake-signature': 'wrong' } }),
  };
});

const SECRET = 'whsec-contract-test';

function resendBody(events: EmailEvent[]): string {
  const e = events[0]!;
  return JSON.stringify({
    type: e.type === 'bounced' ? 'email.bounced' : 'email.complained',
    data: {
      to: [e.address],
      ...(e.type === 'bounced' && {
        bounce: { type: e.hard ? 'Permanent' : 'Transient', ...(e.code && { code: e.code }) },
      }),
    },
  });
}

function svixHeaders(rawBody: string, id: string, secret: string): Record<string, string> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` };
}

/** A stand-in for the Resend API: remembers domains and answers like it. */
function fakeResendFetch() {
  const domains = new Map<string, { id: string; name: string; status: string; records: unknown[] }>();
  return vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const path = url.replace('https://api.resend.com', '');
    const json = (body: unknown) => ({
      ok: true,
      status: 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
    });
    if (path === '/emails') return json({ id: 'resend-msg-1' });
    if (path === '/domains' && init?.method === 'POST') {
      const name = (JSON.parse(init.body ?? '{}') as { name: string }).name;
      const row = {
        id: 'dom_1',
        name,
        status: 'not_started',
        records: [
          {
            record: 'DKIM',
            name: 'resend._domainkey',
            type: 'TXT',
            value: 'p=abc',
            ttl: 'Auto',
            status: 'not_started',
          },
        ],
      };
      domains.set(row.id, row);
      return json(row);
    }
    const id = path.split('/')[2]!;
    if (path.endsWith('/verify')) return json({ id });
    if (init?.method === 'DELETE') return json({ id, deleted: true });
    return json(domains.get(id));
  });
}

runEmailProviderContract('resend', (): EmailProviderHarness => {
  const provider = createResendProvider({ fetch: fakeResendFetch() as unknown as typeof fetch });
  return {
    provider,
    signed: (events) => {
      const rawBody = resendBody(events);
      return { rawBody, headers: svixHeaders(rawBody, events[0]!.eventId, SECRET) };
    },
    unsigned: (events) => {
      const rawBody = resendBody(events);
      return { rawBody, headers: svixHeaders(rawBody, events[0]!.eventId, 'another-secret') };
    },
  };
});

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('RESEND_WEBHOOK_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());
