import { resolveMx } from 'node:dns/promises';
import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { NotConfiguredError, type EmailProvider } from './provider.js';
import {
  inboundBucketClient,
  platformConfigurationSet,
  sesClient,
  tenantNameFor,
  type S3Reader,
  type SesClient,
} from './ses-client.js';
import { sesDomains, type ResolveMx } from './ses-domains.js';
import { sesEvents } from './ses-events.js';
import { sesInbound } from './ses-inbound.js';
import { buildRawMessage, sendFailure } from './ses-message.js';
import { tenantStatus } from './ses-tenant.js';

/** Amazon SES (ADR 0039). The client is passed in by tests; otherwise it is made from SES_REGION. */
export function createSesProvider(
  deps: {
    client?: SesClient;
    fetch?: typeof fetch;
    bucket?: S3Reader;
    resolveMx?: ResolveMx;
  } = {},
): EmailProvider {
  const client = (): SesClient => deps.client ?? sesClient();
  const fetchImpl = deps.fetch ?? ((url: Parameters<typeof fetch>[0], init?: RequestInit) => fetch(url, init));
  const mx = deps.resolveMx ?? ((name: string) => resolveMx(name));
  return {
    name: 'ses',
    configured: () => Boolean(process.env['SES_REGION']?.trim()),

    async send(message, options) {
      const raw = await buildRawMessage(message);
      const to = Array.isArray(message.to) ? message.to : [message.to];
      const tenantName = options?.tenant ? tenantNameFor(options.tenant) : null;
      const platformSet = platformConfigurationSet();
      try {
        const sent = await client().send(
          new SendEmailCommand({
            Content: { Raw: { Data: raw } },
            Destination: { ToAddresses: to },
            ...(tenantName
              ? { TenantName: tenantName, ConfigurationSetName: tenantName }
              : platformSet && { ConfigurationSetName: platformSet }),
          }),
        );
        return { messageId: sent.MessageId ?? '' };
      } catch (err) {
        if (err instanceof NotConfiguredError) throw err;
        throw sendFailure(err);
      }
    },

    domains: {
      register: (name, options) => sesDomains(client(), mx).register(name, options),
      read: (id) => sesDomains(client(), mx).read(id),
      verify: (id) => sesDomains(client(), mx).verify(id),
      remove: (id) => sesDomains(client(), mx).remove(id),
    },

    events: sesEvents(fetchImpl),

    inbound: sesInbound({ fetch: fetchImpl, bucket: () => deps.bucket ?? inboundBucketClient() }),

    tenants: { status: (tenant) => tenantStatus(client(), tenant) },
  };
}

export const sesProvider = createSesProvider();
