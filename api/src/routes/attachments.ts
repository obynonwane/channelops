import { Hono } from 'hono';
import { z } from 'zod';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const attachmentsRoute = new Hono<HonoEnv>();

attachmentsRoute.use(orgContext);

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // docx
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // xlsx
  'text/plain',
]);
const MAX_SIZE = 25 * 1024 * 1024; // 25MB per PRD §8.7

function getR2Client(): S3Client {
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

// POST /api/attachments/upload
attachmentsRoute.post('/upload', async (c) => {
  const missing = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'].filter(
    (k) => !process.env[k],
  );
  if (missing.length > 0) {
    return c.json({ error: `R2 storage not configured. Set: ${missing.join(', ')}` }, 503);
  }

  const orgId = c.get('orgId');

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: 'Invalid multipart request' }, 400);
  }

  const file = formData.get('file');
  const announcementId = formData.get('announcementId');

  if (!file || !(file instanceof File)) {
    return c.json({ error: 'No file provided' }, 400);
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    return c.json({ error: `File type not supported. Allowed: PNG, JPG, GIF, WebP, PDF, DOCX, XLSX, TXT` }, 400);
  }

  if (file.size > MAX_SIZE) {
    return c.json({ error: `File too large — maximum 25 MB` }, 400);
  }

  const announcementSegment =
    typeof announcementId === 'string' && /^[0-9a-f-]{36}$/.test(announcementId) ? announcementId : 'drafts';

  // Sanitise filename: keep alphanumeric, dots, hyphens, underscores
  const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(0, 200);
  const key = `attachments/${orgId}/${announcementSegment}/${Date.now()}_${safeName}`;
  const bucket = process.env['R2_BUCKET_NAME']!;

  let r2: S3Client;
  try {
    r2 = getR2Client();
  } catch {
    return c.json(
      { error: 'R2 storage not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.' },
      503,
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: file.type,
        ContentDisposition: `attachment; filename="${safeName}"`,
      }),
    );
  } catch (err) {
    console.error('R2 upload error', err);
    return c.json({ error: 'Upload failed — please try again' }, 500);
  }

  // Public URL — requires R2 bucket to have public access or a custom domain
  const accountId = process.env['R2_ACCOUNT_ID']!;
  const url = process.env['R2_PUBLIC_URL']
    ? `${process.env['R2_PUBLIC_URL']}/${key}`
    : `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`;

  return c.json(
    {
      url,
      key,
      name: file.name,
      size: file.size,
      type: file.type,
    },
    201,
  );
});

// DELETE /api/attachments/:key  (base64url-encoded key)
attachmentsRoute.delete('/:encodedKey', async (c) => {
  const missing = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'].filter(
    (k) => !process.env[k],
  );
  if (missing.length > 0) {
    return c.json({ error: 'R2 storage not configured' }, 503);
  }

  const orgId = c.get('orgId');
  let key: string;
  try {
    key = Buffer.from(c.req.param('encodedKey'), 'base64url').toString('utf-8');
  } catch {
    return c.json({ error: 'Invalid key' }, 400);
  }

  // Enforce org-scoped prefix — prevent deleting another org's files
  if (!key.startsWith(`attachments/${orgId}/`)) {
    return c.json({ error: 'Not found' }, 404);
  }

  let r2: S3Client;
  try {
    r2 = getR2Client();
  } catch {
    return c.json({ error: 'R2 storage not configured' }, 503);
  }

  try {
    await r2.send(
      new DeleteObjectCommand({
        Bucket: process.env['R2_BUCKET_NAME']!,
        Key: key,
      }),
    );
  } catch (err) {
    console.error('R2 delete error', err);
    return c.json({ error: 'Delete failed' }, 500);
  }

  return c.body(null, 204);
});
