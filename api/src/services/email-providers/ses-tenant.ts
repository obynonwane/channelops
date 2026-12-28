import {
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  CreateTenantCommand,
  CreateTenantResourceAssociationCommand,
  DeleteTenantResourceAssociationCommand,
  GetTenantCommand,
  ListResourceTenantsCommand,
  ListTenantsCommand,
  UpdateConfigurationSetEventDestinationCommand,
} from '@aws-sdk/client-sesv2';
import { sesRegion, tenantNameFor, type SesClient } from './ses-client.js';
import { allowedTopics } from './ses-sns.js';

const exists = (err: unknown): boolean => err instanceof Error && err.name === 'AlreadyExistsException';
const missing = (err: unknown): boolean => err instanceof Error && err.name === 'NotFoundException';

export type TenantScope = {
  tenantName: string;
  configurationSet: string;
  identityArn: (domain: string) => string;
  configArn: string;
};

/** The account and partition live in the tenant's own address: arn:<partition>:ses:<region>:<account>:tenant/<name>/<id>. */
function scopeFrom(tenantName: string, tenantArn: string): TenantScope {
  const [, partition, , , account] = tenantArn.split(':');
  const base = `arn:${partition}:ses:${sesRegion()}:${account}`;
  return {
    tenantName,
    configurationSet: tenantName,
    identityArn: (domain) => `${base}:identity/${domain}`,
    configArn: `${base}:configuration-set/${tenantName}`,
  };
}

function arnOf(arn: string | undefined): string {
  if (!arn) throw new Error('The email service did not say where this organisation’s sending is kept. Try again.');
  return arn;
}

async function createOrRead(client: SesClient, tenantName: string): Promise<string> {
  try {
    const made = await client.send(
      new CreateTenantCommand({
        TenantName: tenantName,
        SuppressionAttributes: { SuppressionScope: 'TENANT', SuppressedReasons: ['BOUNCE', 'COMPLAINT'] },
      }),
    );
    return arnOf(made.TenantArn);
  } catch (err) {
    if (!exists(err)) throw err;
    return arnOf((await client.send(new GetTenantCommand({ TenantName: tenantName }))).Tenant?.TenantArn);
  }
}

/** Makes the organisation's tenant and its configuration set if they are not there yet, and ties the set to the tenant. */
export async function ensureTenant(client: SesClient, key: string): Promise<TenantScope> {
  const tenantName = tenantNameFor(key);
  const scope = scopeFrom(tenantName, await createOrRead(client, tenantName));
  await client.send(new CreateConfigurationSetCommand({ ConfigurationSetName: tenantName })).catch((err: unknown) => {
    if (!exists(err)) throw err;
  });
  await publishEvents(client, tenantName);
  await associate(client, tenantName, scope.configArn);
  return scope;
}

/** Sends the configuration set's bounces and complaints to our topic, so the webhook can block the address. */
async function publishEvents(client: SesClient, configurationSet: string): Promise<void> {
  const topic = process.env['SES_EVENTS_TOPIC_ARN']?.trim();
  if (!topic) return;
  if (!allowedTopics().includes(topic)) {
    throw new Error(
      'Bounce and complaint tracking is not set up correctly. Ask your administrator to check the topic settings.',
    );
  }
  const input = {
    ConfigurationSetName: configurationSet,
    EventDestinationName: 'events',
    EventDestination: {
      Enabled: true,
      MatchingEventTypes: ['BOUNCE', 'COMPLAINT'] as ('BOUNCE' | 'COMPLAINT')[],
      SnsDestination: { TopicArn: topic },
    },
  };
  try {
    await client.send(new CreateConfigurationSetEventDestinationCommand(input));
  } catch (err) {
    if (!exists(err)) throw err;
    await client.send(new UpdateConfigurationSetEventDestinationCommand(input));
  }
}

export async function associate(client: SesClient, tenantName: string, resourceArn: string): Promise<void> {
  await client
    .send(new CreateTenantResourceAssociationCommand({ TenantName: tenantName, ResourceArn: resourceArn }))
    .catch((err: unknown) => {
      if (!exists(err)) throw err;
    });
}

export async function tenantStatus(client: SesClient, key: string): Promise<'healthy' | 'paused' | 'none'> {
  try {
    const found = await client.send(new GetTenantCommand({ TenantName: tenantNameFor(key) }));
    return found.Tenant?.SendingStatus === 'DISABLED' ? 'paused' : 'healthy';
  } catch (err) {
    if (missing(err)) return 'none';
    throw err;
  }
}

/** Takes a domain out of every tenant it is tied to, so it can be deleted. A failure here is not an error: deleting the domain follows. */
export async function dropFromTenants(client: SesClient, domain: string): Promise<void> {
  try {
    const [first] = (await client.send(new ListTenantsCommand({ PageSize: 1 }))).Tenants ?? [];
    if (!first?.TenantArn) return;
    const identityArn = scopeFrom(first.TenantName ?? '', first.TenantArn).identityArn(domain);
    const tied =
      (await client.send(new ListResourceTenantsCommand({ ResourceArn: identityArn }))).ResourceTenants ?? [];
    for (const tenant of tied) {
      await client.send(
        new DeleteTenantResourceAssociationCommand({ TenantName: tenant.TenantName ?? '', ResourceArn: identityArn }),
      );
    }
  } catch {
    // The domain may have no tenant, or we may not be allowed to list them.
  }
}
