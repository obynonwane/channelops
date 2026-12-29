import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSesProvider } from '../services/email-providers/ses.js';
import type { SesClient } from '../services/email-providers/ses-client.js';
import { NotConfiguredError } from '../services/email-providers/provider.js';

function aws(answer: unknown = { MessageId: 'ses-1' }) {
  const inputs: Record<string, unknown>[] = [];
  const client = {
    send: vi.fn(async (command: { input: Record<string, unknown> }) => {
      inputs.push(command.input);
      if (answer instanceof Error) throw answer;
      return answer;
    }),
  } as unknown as SesClient;
  return { client, inputs };
}

const message = {
  to: ['ada@example.com', 'bo@example.com'],
  from: 'news@acme.example',
  fromName: 'Acme News',
  subject: 'Hello',
  text: 'Plain words',
  html: '<p>Hello</p>',
  replyTo: 'r+tok@replies.acme.example',
  headers: { 'List-Unsubscribe': '<https://acme.example/u>' },
  attachments: [
    { filename: 'terms.pdf', content: Buffer.from('PDFDATA').toString('base64'), contentType: 'application/pdf' },
  ],
};

const rawOf = (input: Record<string, unknown>): string =>
  Buffer.from((input['Content'] as { Raw: { Data: Uint8Array } }).Raw.Data).toString('utf8');

beforeEach(() => vi.stubEnv('SES_REGION', 'us-east-1'));
afterEach(() => vi.unstubAllEnvs());

describe('ses sender', () => {
  it('is configured only when SES_REGION is set', () => {
    const provider = createSesProvider({ client: aws().client });
    expect(provider.configured?.()).toBe(true);
    vi.stubEnv('SES_REGION', '');
    expect(provider.configured?.()).toBe(false);
  });

  it('sends one raw message with our headers, reply address and attachment to every recipient', async () => {
    const { client, inputs } = aws();
    const result = await createSesProvider({ client }).send(message);
    expect(result).toEqual({ messageId: 'ses-1' });
    expect(inputs[0]!['Destination']).toEqual({ ToAddresses: ['ada@example.com', 'bo@example.com'] });
    const raw = rawOf(inputs[0]!);
    expect(raw).toContain('Subject: Hello');
    expect(raw).toContain('Reply-To: r+tok@replies.acme.example');
    expect(raw).toContain('List-Unsubscribe: <https://acme.example/u>');
    expect(raw).toContain('filename=terms.pdf');
    expect(raw).toContain(Buffer.from('PDFDATA').toString('base64'));
  });

  it('names the organisation tenant and its settings when one is given, and none for platform mail', async () => {
    const { client, inputs } = aws();
    const provider = createSesProvider({ client });
    await provider.send(message, { tenant: 'acme' });
    await provider.send(message);
    expect(inputs[0]).toMatchObject({ TenantName: 'org-acme', ConfigurationSetName: 'org-acme' });
    expect(inputs[1]).not.toHaveProperty('TenantName');
  });

  it('puts platform mail in the platform configuration set, and keeps an organisation its own', async () => {
    vi.stubEnv('SES_PLATFORM_CONFIGURATION_SET', 'platform-mail');
    const { client, inputs } = aws();
    const provider = createSesProvider({ client });
    await provider.send(message);
    await provider.send(message, { tenant: 'acme' });
    expect(inputs[0]).toMatchObject({ ConfigurationSetName: 'platform-mail' });
    expect(inputs[0]).not.toHaveProperty('TenantName');
    expect(inputs[1]).toMatchObject({ ConfigurationSetName: 'org-acme' });
  });

  it('asks for the setting when there is no region and no client', async () => {
    vi.stubEnv('SES_REGION', '');
    await expect(createSesProvider().send(message)).rejects.toBeInstanceOf(NotConfiguredError);
  });

  it.each([
    ['SendingPausedException', 'Sending paused', /switched off for this organisation/],
    ['MessageRejected', 'Email address is not verified', /start-up stage/],
    ['MailFromDomainNotVerifiedException', 'x', /sending domain is not set up yet/],
  ])('says %s in plain words', async (name, text, expected) => {
    const { client } = aws(Object.assign(new Error(text), { name }));
    const failure = await createSesProvider({ client })
      .send(message)
      .catch((e: Error) => e);
    expect((failure as Error).message).toMatch(expected);
  });

  it('keeps the service message for any other refusal', async () => {
    const { client } = aws(Object.assign(new Error('Illegal address'), { name: 'MessageRejected' }));
    await expect(createSesProvider({ client }).send(message)).rejects.toThrow('Illegal address');
  });
});
