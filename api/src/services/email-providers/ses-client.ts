import { S3Client } from '@aws-sdk/client-s3';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { NotConfiguredError } from './provider.js';

export type SesClient = Pick<SESv2Client, 'send'>;

let cached: { region: string; client: SESv2Client } | null = null;

/** The AWS region comes from SES_REGION; credentials come from the SDK's default chain: AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, or a role when the container can read one (ADR 0040). */
export function sesClient(): SesClient {
  const region = process.env['SES_REGION']?.trim();
  if (!region) throw new NotConfiguredError('SES_REGION is not configured');
  if (cached?.region !== region) cached = { region, client: new SESv2Client({ region }) };
  return cached.client;
}

export type S3Reader = Pick<S3Client, 'send'>;

let cachedS3: { region: string; client: S3Client } | null = null;

/** Reads received mail from the bucket SES stores it in, in SES's own region. */
export function inboundBucketClient(): S3Reader {
  const region = process.env['SES_REGION']?.trim();
  if (!region) throw new NotConfiguredError('SES_REGION is not configured');
  if (cachedS3?.region !== region) cachedS3 = { region, client: new S3Client({ region }) };
  return cachedS3.client;
}

export const sesRegion = (): string => process.env['SES_REGION']?.trim() ?? '';

/** A tenant and its settings are named from the organisation, so one organisation always maps to the same tenant. */
/** The configuration set for mail that belongs to no organisation, so its bounces show in the account's own figures. */
export function platformConfigurationSet(): string | null {
  return process.env['SES_PLATFORM_CONFIGURATION_SET']?.trim() || null;
}

export function tenantNameFor(key: string): string {
  return `org-${key}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
}
