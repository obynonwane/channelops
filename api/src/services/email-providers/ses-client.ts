import { SESv2Client } from '@aws-sdk/client-sesv2';
import { NotConfiguredError } from './provider.js';

export type SesClient = Pick<SESv2Client, 'send'>;

let cached: { region: string; client: SESv2Client } | null = null;

/** The AWS region comes from SES_REGION; credentials come from the instance role, or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. */
export function sesClient(): SesClient {
  const region = process.env['SES_REGION']?.trim();
  if (!region) throw new NotConfiguredError('SES_REGION is not configured');
  if (cached?.region !== region) cached = { region, client: new SESv2Client({ region }) };
  return cached.client;
}

export const sesRegion = (): string => process.env['SES_REGION']?.trim() ?? '';

/** A tenant and its settings are named from the organisation, so one organisation always maps to the same tenant. */
export function tenantNameFor(key: string): string {
  return `org-${key}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
}
