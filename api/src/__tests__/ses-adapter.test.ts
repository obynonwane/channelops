import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSesProvider } from '../services/email-providers/ses.js';
import { tenantNameFor, type SesClient } from '../services/email-providers/ses-client.js';
import { NotConfiguredError } from '../services/email-providers/provider.js';

type Answer = unknown | ((input: Record<string, unknown>) => unknown);
type Call = { name: string; input: Record<string, unknown> };

function aws(answers: Record<string, Answer> = {}) {
  const calls: Call[] = [];
  const client = {
    send: vi.fn(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const name = command.constructor.name.replace(/Command$/, '');
      calls.push({ name, input: command.input });
      const answer = answers[name];
      const value =
        typeof answer === 'function' ? (answer as (i: Record<string, unknown>) => unknown)(command.input) : answer;
      if (value instanceof Error) throw value;
      return value ?? {};
    }),
  } as unknown as SesClient;
  return { client, calls, named: (n: string) => calls.filter((c) => c.name === n) };
}

const awsError = (name: string, message = name): Error => Object.assign(new Error(message), { name });
const TENANT_ARN = 'arn:aws:ses:us-east-1:111122223333:tenant/org-acme/t-1';

const message = {
  to: 'ada@example.com',
  from: 'news@acme.example',
  fromName: 'Acme News',
  subject: 'Hello',
  text: 'Plain words',
  html: '<p>Hello</p>',
  replyTo: 'r+tok@replies.acme.example',
  headers: { 'List-Unsubscribe': '<https://acme.example/u>', 'In-Reply-To': '<abc@acme.example>' },
  attachments: [
    { filename: 'terms.pdf', content: Buffer.from('PDFDATA').toString('base64'), contentType: 'application/pdf' },
  ],
};

beforeEach(() => {
  vi.stubEnv('SES_REGION', 'us-east-1');
  vi.stubEnv('SES_SNS_TOPIC_ARNS', 'arn:aws:sns:us-east-1:111122223333:events');
});
afterEach(() => vi.unstubAllEnvs());

describe('ses configuration', () => {
  it('is configured only when SES_REGION is set', () => {
    const provider = createSesProvider({ client: aws().client });
    expect(provider.configured?.()).toBe(true);
    vi.stubEnv('SES_REGION', '');
    expect(provider.configured?.()).toBe(false);
  });

  it('asks for the setting when a send has no region and no client', async () => {
    vi.stubEnv('SES_REGION', '');
    await expect(createSesProvider().send(message)).rejects.toBeInstanceOf(NotConfiguredError);
  });

  it('names a tenant from the organisation and keeps it a legal name', () => {
    expect(tenantNameFor('3f2a-9c')).toBe('org-3f2a-9c');
    expect(tenantNameFor('a b/c')).toBe('org-a-b-c');
    expect(tenantNameFor('x'.repeat(100))).toHaveLength(64);
  });
});

describe('ses send', () => {
  it('sends one raw message with our headers, reply address and attachment', async () => {
    const { client, named } = aws({ SendEmail: { MessageId: 'ses-1' } });
    const result = await createSesProvider({ client }).send(message);
    expect(result).toEqual({ messageId: 'ses-1' });
    const input = named('SendEmail')[0]!.input as {
      Content: { Raw: { Data: Uint8Array } };
      Destination: { ToAddresses: string[] };
    };
    expect(input.Destination.ToAddresses).toEqual(['ada@example.com']);
    const raw = Buffer.from(input.Content.Raw.Data).toString('utf8');
    expect(raw).toContain('Subject: Hello');
    expect(raw).toContain('Reply-To: r+tok@replies.acme.example');
    expect(raw).toContain('List-Unsubscribe: <https://acme.example/u>');
    expect(raw).toContain('In-Reply-To: <abc@acme.example>');
    expect(raw).toContain('filename=terms.pdf');
    expect(raw).toContain(Buffer.from('PDFDATA').toString('base64'));
    expect(raw).toMatch(/From: "?Acme News"? <news@acme\.example>/);
  });

  it('names the organisation tenant and its settings when one is given', async () => {
    const { client, named } = aws({ SendEmail: { MessageId: 'ses-2' } });
    await createSesProvider({ client }).send(message, { tenant: 'acme' });
    expect(named('SendEmail')[0]!.input).toMatchObject({ TenantName: 'org-acme', ConfigurationSetName: 'org-acme' });
  });

  it('puts platform mail in the platform configuration set when one is set', async () => {
    vi.stubEnv('SES_PLATFORM_CONFIGURATION_SET', 'platform-mail');
    const { client, named } = aws({ SendEmail: { MessageId: 'ses-4' } });
    await createSesProvider({ client }).send(message);
    expect(named('SendEmail')[0]!.input).toMatchObject({ ConfigurationSetName: 'platform-mail' });
    expect(named('SendEmail')[0]!.input).not.toHaveProperty('TenantName');
    vi.unstubAllEnvs();
  });

  it("keeps an organisation's own configuration set when a platform one is set", async () => {
    vi.stubEnv('SES_PLATFORM_CONFIGURATION_SET', 'platform-mail');
    const { client, named } = aws({ SendEmail: { MessageId: 'ses-5' } });
    await createSesProvider({ client }).send(message, { tenant: 'acme' });
    expect(named('SendEmail')[0]!.input).toMatchObject({ ConfigurationSetName: 'org-acme' });
    vi.unstubAllEnvs();
  });

  it('sends platform mail without a tenant', async () => {
    const { client, named } = aws({ SendEmail: { MessageId: 'ses-3' } });
    await createSesProvider({ client }).send(message);
    expect(named('SendEmail')[0]!.input).not.toHaveProperty('TenantName');
    expect(named('SendEmail')[0]!.input).not.toHaveProperty('ConfigurationSetName');
  });

  it('says in plain words when sending is paused', async () => {
    const { client } = aws({ SendEmail: awsError('SendingPausedException', 'Sending paused for tenant org-acme') });
    const failure = await createSesProvider({ client })
      .send(message, { tenant: 'acme' })
      .catch((e: Error) => e);
    expect((failure as Error).message).toMatch(/switched off for this organisation/);
    expect((failure as Error).message).not.toMatch(/\bSES\b|Exception|tenant|org-acme/);
  });

  it('says in plain words when the account is still in its start-up stage', async () => {
    const { client } = aws({
      SendEmail: awsError('MessageRejected', 'Email address is not verified. The following identities failed'),
    });
    const failure = await createSesProvider({ client })
      .send(message)
      .catch((e: Error) => e);
    expect((failure as Error).message).toMatch(/start-up stage/);
    expect((failure as Error).message).not.toMatch(/\bSES\b|Exception|identities/);
  });

  it('says in plain words when the domain is not ready', async () => {
    const { client } = aws({ SendEmail: awsError('MailFromDomainNotVerifiedException') });
    const failure = await createSesProvider({ client })
      .send(message)
      .catch((e: Error) => e);
    expect((failure as Error).message).toMatch(/sending domain is not set up yet/);
  });

  it('keeps the service message for any other refusal', async () => {
    const { client } = aws({ SendEmail: awsError('MessageRejected', 'Illegal address') });
    await expect(createSesProvider({ client }).send(message)).rejects.toThrow('Illegal address');
  });
});

const identity = (over: Record<string, unknown> = {}) => ({
  VerifiedForSendingStatus: true,
  DkimAttributes: { Status: 'SUCCESS', Tokens: ['aaa', 'bbb', 'ccc'] },
  MailFromAttributes: {
    MailFromDomain: 'bounce.acme.example',
    MailFromDomainStatus: 'SUCCESS',
    BehaviorOnMxFailure: 'USE_DEFAULT_VALUE',
  },
  ...over,
});

describe('ses domains', () => {
  it('registers a domain under the organisation tenant and returns the records to add', async () => {
    const { client, calls } = aws({
      CreateTenant: { TenantArn: TENANT_ARN },
      GetEmailIdentity: identity({
        VerifiedForSendingStatus: false,
        DkimAttributes: { Status: 'PENDING', Tokens: ['aaa', 'bbb', 'ccc'] },
      }),
    });
    const domain = await createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' });

    expect(calls.map((c) => c.name)).toEqual([
      'CreateTenant',
      'CreateConfigurationSet',
      'CreateTenantResourceAssociation',
      'CreateEmailIdentity',
      'PutEmailIdentityMailFromAttributes',
      'CreateTenantResourceAssociation',
      'GetEmailIdentity',
    ]);
    expect(calls[0]!.input).toMatchObject({
      TenantName: 'org-acme',
      SuppressionAttributes: { SuppressionScope: 'TENANT' },
    });
    expect(calls[2]!.input).toMatchObject({
      TenantName: 'org-acme',
      ResourceArn: 'arn:aws:ses:us-east-1:111122223333:configuration-set/org-acme',
    });
    expect(calls[3]!.input).toMatchObject({ EmailIdentity: 'acme.example', ConfigurationSetName: 'org-acme' });
    expect(calls[4]!.input).toMatchObject({
      MailFromDomain: 'bounce.acme.example',
      BehaviorOnMxFailure: 'USE_DEFAULT_VALUE',
    });
    expect(calls[5]!.input).toMatchObject({
      ResourceArn: 'arn:aws:ses:us-east-1:111122223333:identity/acme.example',
    });

    expect(domain.providerDomainId).toBe('acme.example');
    expect(domain.status).toBe('pending');
    expect(domain.records).toEqual([
      {
        record: 'DKIM',
        name: 'aaa._domainkey.acme.example',
        type: 'CNAME',
        value: 'aaa.dkim.amazonses.com',
        ttl: 'Auto',
        status: 'pending',
      },
      {
        record: 'DKIM',
        name: 'bbb._domainkey.acme.example',
        type: 'CNAME',
        value: 'bbb.dkim.amazonses.com',
        ttl: 'Auto',
        status: 'pending',
      },
      {
        record: 'DKIM',
        name: 'ccc._domainkey.acme.example',
        type: 'CNAME',
        value: 'ccc.dkim.amazonses.com',
        ttl: 'Auto',
        status: 'pending',
      },
      {
        record: 'SPF',
        name: 'bounce.acme.example',
        type: 'MX',
        value: 'feedback-smtp.us-east-1.amazonses.com',
        priority: 10,
        ttl: 'Auto',
        status: 'verified',
      },
      {
        record: 'SPF',
        name: 'bounce.acme.example',
        type: 'TXT',
        value: 'v=spf1 include:amazonses.com ~all',
        ttl: 'Auto',
        status: 'verified',
      },
    ]);
  });

  it('sends the settings’ bounces and complaints to our topic when one is set', async () => {
    vi.stubEnv('SES_EVENTS_TOPIC_ARN', 'arn:aws:sns:us-east-1:111122223333:events');
    const { client, named } = aws({ CreateTenant: { TenantArn: TENANT_ARN }, GetEmailIdentity: identity() });
    await createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' });
    expect(named('CreateConfigurationSetEventDestination')[0]!.input).toEqual({
      ConfigurationSetName: 'org-acme',
      EventDestinationName: 'events',
      EventDestination: {
        Enabled: true,
        MatchingEventTypes: ['BOUNCE', 'COMPLAINT'],
        SnsDestination: { TopicArn: 'arn:aws:sns:us-east-1:111122223333:events' },
      },
    });
  });

  it('points an event destination that already exists at the current topic', async () => {
    vi.stubEnv('SES_EVENTS_TOPIC_ARN', 'arn:aws:sns:us-east-1:111122223333:events');
    const { client, named } = aws({
      CreateTenant: { TenantArn: TENANT_ARN },
      CreateConfigurationSetEventDestination: awsError('AlreadyExistsException'),
      GetEmailIdentity: identity(),
    });
    await createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' });
    expect(named('UpdateConfigurationSetEventDestination')[0]!.input).toMatchObject({
      ConfigurationSetName: 'org-acme',
      EventDestination: { SnsDestination: { TopicArn: 'arn:aws:sns:us-east-1:111122223333:events' } },
    });
  });

  it('refuses to register when the events topic is not one the webhook accepts', async () => {
    vi.stubEnv('SES_SNS_TOPIC_ARNS', 'arn:aws:sns:us-east-1:111122223333:other');
    vi.stubEnv('SES_EVENTS_TOPIC_ARN', 'arn:aws:sns:us-east-1:111122223333:events');
    const { client, named } = aws({ CreateTenant: { TenantArn: TENANT_ARN } });
    await expect(createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' })).rejects.toThrow(
      /not set up correctly/,
    );
    expect(named('CreateEmailIdentity')).toHaveLength(0);
  });

  it('adds no event destination when no topic is set, and tolerates one that exists', async () => {
    const none = aws({ CreateTenant: { TenantArn: TENANT_ARN }, GetEmailIdentity: identity() });
    await createSesProvider({ client: none.client }).domains!.register('acme.example', { tenant: 'acme' });
    expect(none.named('CreateConfigurationSetEventDestination')).toHaveLength(0);

    vi.stubEnv('SES_EVENTS_TOPIC_ARN', 'arn:aws:sns:us-east-1:111122223333:events');
    const again = aws({
      CreateTenant: { TenantArn: TENANT_ARN },
      CreateConfigurationSetEventDestination: awsError('AlreadyExistsException'),
      GetEmailIdentity: identity(),
    });
    await expect(
      createSesProvider({ client: again.client }).domains!.register('acme.example', { tenant: 'acme' }),
    ).resolves.toMatchObject({ providerDomainId: 'acme.example' });
  });

  it('reuses a tenant, settings and domain that are already there', async () => {
    const { client, named } = aws({
      CreateTenant: awsError('AlreadyExistsException'),
      GetTenant: { Tenant: { TenantArn: TENANT_ARN } },
      CreateConfigurationSet: awsError('AlreadyExistsException'),
      CreateEmailIdentity: awsError('AlreadyExistsException'),
      CreateTenantResourceAssociation: awsError('AlreadyExistsException'),
      GetEmailIdentity: identity(),
    });
    const domain = await createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' });
    expect(named('GetTenant')).toHaveLength(1);
    expect(domain.status).toBe('verified');
  });

  it('registers a domain without a tenant when none is given', async () => {
    const { client, calls } = aws({ GetEmailIdentity: identity() });
    await createSesProvider({ client }).domains!.register('acme.example');
    expect(calls.map((c) => c.name)).toEqual([
      'CreateEmailIdentity',
      'PutEmailIdentityMailFromAttributes',
      'GetEmailIdentity',
    ]);
    expect(calls[0]!.input).not.toHaveProperty('ConfigurationSetName');
  });

  it('passes on a refusal to register', async () => {
    const { client } = aws({ CreateEmailIdentity: awsError('BadRequestException', 'Invalid domain') });
    await expect(createSesProvider({ client }).domains!.register('acme.example')).rejects.toThrow('Invalid domain');
  });

  it.each([
    ['everything confirmed', identity(), 'verified'],
    ['SES cannot send yet', identity({ VerifiedForSendingStatus: false }), 'pending'],
    ['signing not confirmed', identity({ DkimAttributes: { Status: 'PENDING', Tokens: ['a'] } }), 'pending'],
    [
      'return address not confirmed',
      identity({ MailFromAttributes: { MailFromDomain: 'bounce.acme.example', MailFromDomainStatus: 'PENDING' } }),
      'pending',
    ],
    ['signing failed', identity({ DkimAttributes: { Status: 'FAILED', Tokens: ['a'] } }), 'failed'],
  ])('reads %s as %s', async (_label, found, status) => {
    const { client } = aws({ GetEmailIdentity: found });
    expect((await createSesProvider({ client }).domains!.read('acme.example')).status).toBe(status);
  });

  it('marks each record by what SES has confirmed', async () => {
    const { client } = aws({
      GetEmailIdentity: identity({
        MailFromAttributes: { MailFromDomain: 'bounce.acme.example', MailFromDomainStatus: 'FAILED' },
      }),
    });
    const { records } = await createSesProvider({ client }).domains!.read('acme.example');
    expect(records.filter((r) => r.record === 'DKIM').every((r) => r.status === 'verified')).toBe(true);
    expect(records.filter((r) => r.record === 'SPF').every((r) => r.status === 'failed')).toBe(true);
  });

  it('never fails when asked to look again, and calls nothing', async () => {
    const { client, calls } = aws();
    await expect(createSesProvider({ client }).domains!.verify('acme.example')).resolves.toBeUndefined();
    expect(calls).toEqual([]);
  });

  it('takes the domain out of its tenant, then removes it at SES', async () => {
    const { client, calls } = aws({
      ListTenants: { Tenants: [{ TenantName: 'org-acme', TenantArn: TENANT_ARN }] },
      ListResourceTenants: { ResourceTenants: [{ TenantName: 'org-acme' }] },
    });
    await createSesProvider({ client }).domains!.remove('acme.example');
    expect(calls.map((c) => c.name)).toEqual([
      'ListTenants',
      'ListResourceTenants',
      'DeleteTenantResourceAssociation',
      'DeleteEmailIdentity',
    ]);
    expect(calls[2]!.input).toEqual({
      TenantName: 'org-acme',
      ResourceArn: 'arn:aws:ses:us-east-1:111122223333:identity/acme.example',
    });
    expect(calls[3]!.input).toEqual({ EmailIdentity: 'acme.example' });
  });

  it('still removes the domain when the tenants cannot be listed', async () => {
    const { client, named } = aws({ ListTenants: awsError('AccessDeniedException') });
    await createSesProvider({ client }).domains!.remove('acme.example');
    expect(named('DeleteEmailIdentity')).toHaveLength(1);
  });

  it('says what went wrong when SES does not give the tenant an address', async () => {
    const { client } = aws({ CreateTenant: {} });
    await expect(createSesProvider({ client }).domains!.register('acme.example', { tenant: 'acme' })).rejects.toThrow(
      /did not say where/,
    );
  });
});

describe('ses tenant health', () => {
  it.each([
    ['ENABLED', 'healthy'],
    ['REINSTATED', 'healthy'],
    ['DISABLED', 'paused'],
  ])('reads a tenant sending status of %s as %s', async (sending, expected) => {
    const { client } = aws({ GetTenant: { Tenant: { SendingStatus: sending } } });
    expect(await createSesProvider({ client }).tenants!.status('acme')).toBe(expected);
  });

  it('says none when the organisation has no tenant', async () => {
    const { client } = aws({ GetTenant: awsError('NotFoundException') });
    expect(await createSesProvider({ client }).tenants!.status('acme')).toBe('none');
  });
});
