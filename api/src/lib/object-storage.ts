import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';

const REQUIRED = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'] as const;

export function storageConfigured(): boolean {
  return REQUIRED.every((k) => !!process.env[k]);
}

/** Logos are fetched by Slack and browsers, so they also need a public address. */
export function publicStorageConfigured(): boolean {
  return storageConfigured() && !!process.env['R2_PUBLIC_URL'];
}

export function getR2Client(): S3Client {
  const accountId = process.env['R2_ACCOUNT_ID'];
  const accessKeyId = process.env['R2_ACCESS_KEY_ID'];
  const secretAccessKey = process.env['R2_SECRET_ACCESS_KEY'];
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('R2_NOT_CONFIGURED');
  }
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

/** The address a browser or Slack can fetch the object from; needs a public bucket or `R2_PUBLIC_URL`. */
export function publicUrlFor(key: string): string {
  const publicBase = process.env['R2_PUBLIC_URL'];
  if (publicBase) return `${publicBase}/${key}`;
  return `https://${process.env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com/${process.env['R2_BUCKET_NAME']}/${key}`;
}

function orgStorageBase(orgId: string): string | null {
  if (!storageConfigured()) return null;
  try {
    const parsed = new URL(publicUrlFor(`attachments/${orgId}/`));
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** True only for an https address inside this organisation's own upload folder in the file storage. */
export function isOrgStorageUrl(raw: string, orgId: string): boolean {
  const base = orgStorageBase(orgId);
  if (!base) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && url.href.startsWith(base);
  } catch {
    return false;
  }
}

export const FOREIGN_ATTACHMENT_MESSAGE = 'Attachments must be files uploaded to ChannelOps.';

/** True when a link is not in the organisation's upload folder and was not already saved on the item being changed. */
export function hasForeignAttachment(
  urls: string[] | undefined,
  orgId: string,
  keep: string[] | null | undefined,
): boolean {
  return (urls ?? []).some((url) => !keep?.includes(url) && !isOrgStorageUrl(url, orgId));
}

export async function putObject(
  key: string,
  body: Buffer,
  contentType: string,
  contentDisposition?: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: process.env['R2_BUCKET_NAME']!,
      Key: key,
      Body: body,
      ContentType: contentType,
      ...(contentDisposition && { ContentDisposition: contentDisposition }),
    }),
  );
}

export async function deleteObject(key: string): Promise<void> {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: process.env['R2_BUCKET_NAME']!, Key: key }));
}

export async function getObjectBytes(key: string): Promise<Buffer> {
  const out = await getR2Client().send(new GetObjectCommand({ Bucket: process.env['R2_BUCKET_NAME']!, Key: key }));
  if (!out.Body) throw new Error('Empty object');
  return Buffer.from(await out.Body.transformToByteArray());
}

/** The stored type and size of an object, or null when it is not there. */
export async function headObject(
  key: string,
): Promise<{ contentType: string; size: number; name: string | null } | null> {
  try {
    const out = await getR2Client().send(new HeadObjectCommand({ Bucket: process.env['R2_BUCKET_NAME']!, Key: key }), {
      abortSignal: AbortSignal.timeout(3000),
    });
    return {
      contentType: out.ContentType ?? '',
      size: out.ContentLength ?? 0,
      name: decodedName(out.Metadata?.['name']),
    };
  } catch {
    return null;
  }
}

/** The object key inside the bucket for one of our own file addresses. */
export function keyFromUrl(url: string): string | null {
  const base = publicUrlFor('');
  if (!url.startsWith(base)) return null;
  try {
    return decodeURIComponent(url.slice(base.length));
  } catch {
    return null;
  }
}

function decodedName(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}
