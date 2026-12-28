import {
  CreateEmailIdentityCommand,
  DeleteEmailIdentityCommand,
  GetEmailIdentityCommand,
  PutEmailIdentityMailFromAttributesCommand,
  type GetEmailIdentityCommandOutput,
} from '@aws-sdk/client-sesv2';
import type { DnsRecord, EmailProvider, ProviderDomain } from './provider.js';
import { sesRegion, type SesClient } from './ses-client.js';
import { associate, dropFromTenants, ensureTenant } from './ses-tenant.js';

const MAIL_FROM_LABEL = 'bounce';

type Step = 'PENDING' | 'SUCCESS' | 'FAILED' | 'TEMPORARY_FAILURE' | 'NOT_STARTED' | undefined;

const wordFor = (step: Step): string => (step === 'SUCCESS' ? 'verified' : step === 'FAILED' ? 'failed' : 'pending');

function recordsFor(domain: string, found: GetEmailIdentityCommandOutput): DnsRecord[] {
  const dkim = wordFor(found.DkimAttributes?.Status);
  const mailFrom = found.MailFromAttributes?.MailFromDomain ?? `${MAIL_FROM_LABEL}.${domain}`;
  const mail = wordFor(found.MailFromAttributes?.MailFromDomainStatus);
  return [
    ...(found.DkimAttributes?.Tokens ?? []).map((token) => ({
      record: 'DKIM',
      name: `${token}._domainkey.${domain}`,
      type: 'CNAME',
      value: `${token}.dkim.amazonses.com`,
      ttl: 'Auto',
      status: dkim,
    })),
    {
      record: 'SPF',
      name: mailFrom,
      type: 'MX',
      value: `feedback-smtp.${sesRegion()}.amazonses.com`,
      priority: 10,
      ttl: 'Auto',
      status: mail,
    },
    {
      record: 'SPF',
      name: mailFrom,
      type: 'TXT',
      value: 'v=spf1 include:amazonses.com ~all',
      ttl: 'Auto',
      status: mail,
    },
  ];
}

/** Verified only when SES can send from the domain, its signing is confirmed and its return address is confirmed. */
function statusOf(found: GetEmailIdentityCommandOutput): string {
  const ready =
    found.VerifiedForSendingStatus === true &&
    found.DkimAttributes?.Status === 'SUCCESS' &&
    found.MailFromAttributes?.MailFromDomainStatus === 'SUCCESS';
  if (ready) return 'verified';
  const failed =
    found.DkimAttributes?.Status === 'FAILED' || found.MailFromAttributes?.MailFromDomainStatus === 'FAILED';
  return failed ? 'failed' : 'pending';
}

async function read(client: SesClient, domain: string): Promise<ProviderDomain> {
  const found = await client.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
  return { providerDomainId: domain, status: statusOf(found), records: recordsFor(domain, found) };
}

async function createIdentity(client: SesClient, domain: string, configurationSet?: string): Promise<void> {
  try {
    await client.send(
      new CreateEmailIdentityCommand({
        EmailIdentity: domain,
        ...(configurationSet && { ConfigurationSetName: configurationSet }),
      }),
    );
  } catch (err) {
    if (!(err instanceof Error && err.name === 'AlreadyExistsException')) throw err;
  }
  await client.send(
    new PutEmailIdentityMailFromAttributesCommand({
      EmailIdentity: domain,
      MailFromDomain: `${MAIL_FROM_LABEL}.${domain}`,
      BehaviorOnMxFailure: 'USE_DEFAULT_VALUE',
    }),
  );
}

export type ResolveMx = (name: string) => Promise<{ exchange: string; priority: number }[]>;

/** A reply domain's id starts with this, so it is never taken for a sending domain whose identity is missing. */
const RECEIVING_PREFIX = 'receiving:';

/** A reply domain only receives, so SES holds no identity for it: it is ready once its MX record points at SES. */
async function receivingDomain(id: string, resolveMx: ResolveMx): Promise<ProviderDomain> {
  const name = id.slice(RECEIVING_PREFIX.length);
  const target = `inbound-smtp.${sesRegion()}.amazonaws.com`;
  const found = await resolveMx(name).catch(() => []);
  const status = found.some((r) => r.exchange.toLowerCase().replace(/\.$/, '') === target) ? 'verified' : 'pending';
  return {
    providerDomainId: id,
    status,
    records: [{ record: 'Receiving', name, type: 'MX', value: target, priority: 10, ttl: 'Auto', status }],
  };
}

export function sesDomains(client: SesClient, resolveMx: ResolveMx): NonNullable<EmailProvider['domains']> {
  const receiving = (id: string): boolean => id.startsWith(RECEIVING_PREFIX);
  return {
    async register(name, options) {
      if (options?.receiving) return receivingDomain(`${RECEIVING_PREFIX}${name}`, resolveMx);
      const scope = options?.tenant ? await ensureTenant(client, options.tenant) : null;
      await createIdentity(client, name, scope?.configurationSet);
      if (scope) await associate(client, scope.tenantName, scope.identityArn(name));
      return read(client, name);
    },
    read: (id) => (receiving(id) ? receivingDomain(id, resolveMx) : read(client, id)),
    // SES looks at the DNS records on its own schedule; there is no call that makes it look sooner.
    async verify() {},
    async remove(id) {
      if (receiving(id)) return;
      await dropFromTenants(client, id);
      await client.send(new DeleteEmailIdentityCommand({ EmailIdentity: id }));
    },
  };
}
