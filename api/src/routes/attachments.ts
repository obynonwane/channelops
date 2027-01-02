import { Hono } from 'hono';
import { z } from 'zod';
import type { S3Client } from '@aws-sdk/client-s3';
import { PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getR2Client, publicUrlFor } from '../lib/object-storage.js';
import {
  ACCEPTED_LIST,
  bytesMatch,
  effectiveType,
  isAccepted,
  kindOf,
  maxBytes,
  type MediaLimits,
  OTHER_PLATFORMS_MAX_BYTES,
  voiceProblem,
} from '../lib/attachment-kinds.js';
import { getDb } from '../database.js';
import { mediaLimits } from '../services/whatsapp-linked-settings.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

async function fileRefusal(file: File, type: string, voice: boolean, limits: MediaLimits): Promise<string | null> {
  if (!isAccepted(type)) return `File type not supported. Allowed: ${ACCEPTED_LIST}`;
  const limit = maxBytes(type, limits);
  if (file.size > limit) return `File too large. The limit for this kind of file is ${Math.floor(limit / 1048576)} MB.`;
  if (!bytesMatch(type, new Uint8Array(await file.slice(0, 32).arrayBuffer()))) {
    return 'This file is not what its name says it is. Check the file and try again.';
  }
  return voiceProblem(type, voice);
}

export const attachmentsRoute = new Hono<HonoEnv>();

attachmentsRoute.use(orgContext);

// POST /api/attachments/upload
attachmentsRoute.post('/upload', async (c) => {
  const missing = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'].filter(
    (k) => !process.env[k],
  );
  if (missing.length > 0) {
    return c.json({ error: `R2 storage not configured. Set: ${missing.join(', ')}` }, 503);
  }

  const orgId = c.get('orgId');

  const limits = await mediaLimits(getDb());
  const biggest = Math.max(...Object.values(limits), OTHER_PLATFORMS_MAX_BYTES / 1048576) * 1048576;
  if (Number(c.req.header('content-length') ?? 0) > biggest + 1048576) {
    return c.json({ error: `File too large. The limit is ${Math.floor(biggest / 1048576)} MB.` }, 400);
  }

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

  const voice = formData.get('voice') === 'true';
  const type = effectiveType(file.name, file.type);
  const refusal = await fileRefusal(file, type, voice, limits);
  if (refusal) return c.json({ error: refusal }, 400);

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
        ContentType: type,
        Metadata: { name: encodeURIComponent(file.name).slice(0, 400) },
        ContentDisposition: `attachment; filename="${safeName}"`,
      }),
    );
  } catch (err) {
    console.error('R2 upload error', err);
    return c.json({ error: 'Upload failed — please try again' }, 500);
  }

  const url = publicUrlFor(key);

  return c.json(
    {
      url,
      key,
      name: file.name,
      size: file.size,
      type,
      mimeType: type,
      kind: kindOf(type, voice),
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
