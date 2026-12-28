import {
  CreateConfigurationSetCommand,
  CreateTenantCommand,
  CreateTenantResourceAssociationCommand,
  GetTenantCommand,
} from '@aws-sdk/client-sesv2';
import { sesRegion, tenantNameFor, type SesClient } from './ses-client.js';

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

async function createOrRead(client: SesClient, tenantName: string): Promise<string> {
  try {
    const made = await client.send(
      new CreateTenantCommand({
        TenantName: tenantName,
        SuppressionAttributes: { SuppressionScope: 'TENANT', SuppressedReasons: ['BOUNCE', 'COMPLAINT'] },
      }),
    );
    return made.TenantArn ?? '';
  } catch (err) {
    if (!exists(err)) throw err;
    return (await client.send(new GetTenantCommand({ TenantName: tenantName }))).Tenant?.TenantArn ?? '';
  }
}

/** Makes the organisation's tenant and its configuration set if they are not there yet, and ties the set to the tenant. */
export async function ensureTenant(client: SesClient, key: string): Promise<TenantScope> {
  const tenantName = tenantNameFor(key);
  const scope = scopeFrom(tenantName, await createOrRead(client, tenantName));
  await client.send(new CreateConfigurationSetCommand({ ConfigurationSetName: tenantName })).catch((err: unknown) => {
    if (!exists(err)) throw err;
  });
  await associate(client, tenantName, scope.configArn);
  return scope;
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
