import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { NotConfiguredError, type EmailProvider } from './provider.js';
import { sesClient, tenantNameFor, type SesClient } from './ses-client.js';
import { sesDomains } from './ses-domains.js';
import { sesEvents } from './ses-events.js';
import { buildRawMessage, sendFailure } from './ses-message.js';
import { tenantStatus } from './ses-tenant.js';

/** Amazon SES (ADR 0039). The client is passed in by tests; otherwise it is made from SES_REGION. */
export function createSesProvider(deps: { client?: SesClient; fetch?: typeof fetch } = {}): EmailProvider {
  const client = (): SesClient => deps.client ?? sesClient();
  return {
    name: 'ses',
    configured: () => Boolean(process.env['SES_REGION']?.trim()),

    async send(message, options) {
      const raw = await buildRawMessage(message);
      const to = Array.isArray(message.to) ? message.to : [message.to];
      const tenantName = options?.tenant ? tenantNameFor(options.tenant) : null;
      try {
        const sent = await client().send(
          new SendEmailCommand({
            Content: { Raw: { Data: raw } },
            Destination: { ToAddresses: to },
            ...(tenantName && { TenantName: tenantName, ConfigurationSetName: tenantName }),
          }),
        );
        return { messageId: sent.MessageId ?? '' };
      } catch (err) {
        if (err instanceof NotConfiguredError) throw err;
        throw sendFailure(err);
      }
    },

    domains: {
      register: (name, options) => sesDomains(client()).register(name, options),
      read: (id) => sesDomains(client()).read(id),
      verify: (id) => sesDomains(client()).verify(id),
      remove: (id) => sesDomains(client()).remove(id),
    },

    events: sesEvents(deps.fetch ?? ((url, init) => fetch(url, init))),

    tenants: { status: (tenant) => tenantStatus(client(), tenant) },
  };
}

export const sesProvider = createSesProvider();
