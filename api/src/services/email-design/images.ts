import { randomUUID } from 'node:crypto';
import { putObject, publicUrlFor, storageConfigured } from '../../lib/object-storage.js';
import { scanBuffer, scannerConfigured } from '../../lib/virus-scan.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES_MESSAGE = 'Use a PNG, JPG, GIF or WebP picture.';
export const IMAGE_TOO_BIG_MESSAGE = 'That picture is too large. The most is 5 MB.';
export const IMAGE_UNSAFE_MESSAGE = 'That picture could not be accepted. Try a different one.';
export const STORAGE_OFF_MESSAGE = 'Picture storage is not set up yet.';

const SIGNATURES: { type: string; ext: string; matches: (b: Buffer) => boolean }[] = [
  {
    type: 'image/png',
    ext: 'png',
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { type: 'image/jpeg', ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/gif', ext: 'gif', matches: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')) },
  {
    type: 'image/webp',
    ext: 'webp',
    matches: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

/** The picture type from the first bytes of the file, never from the name or the type the sender claimed. */
export function sniffImage(bytes: Buffer): { type: string; ext: string } | null {
  return SIGNATURES.find((s) => s.matches(bytes)) ?? null;
}

export type StoredImage = { ok: true; url: string } | { ok: false; error: string; status: 400 | 503 };

/** Stores a design picture in the organisation's own folder, after checking what the file really is. */
export async function storeDesignImage(orgId: string, bytes: Buffer): Promise<StoredImage> {
  if (!storageConfigured()) return { ok: false, error: STORAGE_OFF_MESSAGE, status: 503 };
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, error: IMAGE_TOO_BIG_MESSAGE, status: 400 };
  const kind = sniffImage(bytes);
  if (!kind) return { ok: false, error: IMAGE_TYPES_MESSAGE, status: 400 };
  if (scannerConfigured() && (await scanBuffer(bytes)) !== 'clean')
    return { ok: false, error: IMAGE_UNSAFE_MESSAGE, status: 400 };
  const key = `attachments/${orgId}/designs/${randomUUID()}.${kind.ext}`;
  await putObject(key, bytes, kind.type, 'inline');
  return { ok: true, url: publicUrlFor(key) };
}
