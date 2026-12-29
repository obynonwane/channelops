import { SendEmailCommand } from '@aws-sdk/client-sesv2';
import { NotConfiguredError, type EmailProvider } from './provider.js';
import { platformConfigurationSet, sesClient, tenantNameFor, type SesClient } from './ses-client.js';
import { buildRawMessage, sendFailure } from './ses-message.js';

/** Amazon SES, sending only (ADR 0039); domains and webhooks live in the api. The client is passed in by tests. */
export function createSesProvider(deps: { client?: SesClient } = {}): EmailProvider {
  return {
    name: 'ses',
    configured: () => Boolean(process.env['SES_REGION']?.trim()),

    async send(message, options) {
      const raw = await buildRawMessage(message);
      const to = Array.isArray(message.to) ? message.to : [message.to];
      const tenantName = options?.tenant ? tenantNameFor(options.tenant) : null;
      const platformSet = platformConfigurationSet();
      try {
        const sent = await (deps.client ?? sesClient()).send(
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
  };
}
