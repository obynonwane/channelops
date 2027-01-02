import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { decryptSecret, encryptSecret } from '../../db/lib/secrets.js';
import type { MediaAudience, MediaKind } from './engine.js';
import type { walKeys } from './keys.js';
import type { LinkedSettings } from './settings.js';

export type Attachment = { url: string; name: string; mimeType: string; size: number; kind: MediaKind };

/** One WhatsApp message of a send: the text alone (index null) or one file, with the text as its caption when it takes one. */
export type Part = { id: string; index: number | null; caption: string };

const CAPTION_KINDS: MediaKind[] = ['image', 'video', 'document'];
/** WhatsApp cuts or refuses a longer caption, so a longer text goes first as its own message. */
export const CAPTION_MAX = 1024;
const CHANNEL_KINDS: MediaKind[] = ['image', 'video'];

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SENDABLE = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'audio/mpeg',
  'audio/ogg',
  'application/pdf',
  DOCX,
  XLSX,
  'text/calendar',
]);

/** The messages of a send, in order. The text is the caption of the first file when that file takes one, else its own first message. */
export function partsOf(text: string, files: Attachment[]): Part[] {
  const first = files[0];
  if (!first) return [{ id: 'text', index: null, caption: text }];
  const captioned = CAPTION_KINDS.includes(first.kind) && text.length <= CAPTION_MAX;
  const parts: Part[] = files.map((_, index) => ({
    id: `file:${index}`,
    index,
    caption: index === 0 && captioned ? text : '',
  }));
  return captioned || text === '' ? parts : [{ id: 'text', index: null, caption: text }, ...parts];
}

function limitMb(kind: MediaKind, settings: LinkedSettings): number {
  if (kind === 'image') return settings.mediaImageMb;
  if (kind === 'video') return settings.mediaVideoMb;
  if (kind === 'document') return settings.mediaDocumentMb;
  return settings.mediaAudioMb;
}

export const limitBytes = (kind: MediaKind, settings: LinkedSettings): number => limitMb(kind, settings) * 1024 * 1024;

/** The plain reason a file cannot go to this group or channel, or null. The api checks the same rules; the worker repeats them. */
export function mediaProblem(
  files: Attachment[],
  target: { name: string; isChannel: boolean },
  settings: LinkedSettings,
): string | null {
  for (const file of files) {
    if (!SENDABLE.has(file.mimeType)) {
      return `${file.name} cannot be sent from a linked WhatsApp number. Use a photo, a video, audio, or a PDF, Word, Excel or calendar file.`;
    }
    if (file.kind === 'voice' && file.mimeType !== 'audio/ogg') {
      return `${file.name} cannot be sent as a voice note. A voice note must be an OGG audio file.`;
    }
    if (target.isChannel && !CHANNEL_KINDS.includes(file.kind)) {
      return `Channel ${target.name} takes photos and videos only. Remove ${file.name} or choose groups instead.`;
    }
    if (file.size > limitBytes(file.kind, settings)) {
      return `${file.name} is larger than the ${limitMb(file.kind, settings)} MB limit for this kind of file.`;
    }
  }
  return null;
}

/** A problem with the stored file itself, not with WhatsApp: the person has to attach it again. */
export class FileProblem extends Error {}

export class FileTooLarge extends FileProblem {}

/** Reads a stored file into memory, refusing one over the limit whatever its stored size says. */
export async function downloadFile(file: Attachment, maxBytes: number, timeoutMs = 120_000): Promise<Buffer> {
  const res = await fetch(file.url, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
  if (!res?.ok) throw new FileProblem(`${file.name} could not be read from storage. Attach it again and send.`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new FileTooLarge(`${file.name} is larger than its limit. Use a smaller file.`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > maxBytes) throw new FileTooLarge(`${file.name} is larger than its limit. Use a smaller file.`);
  return data;
}

type Keys = ReturnType<typeof walKeys>;

const MEDIA_SECONDS = 24 * 3600;
const PARTS_SECONDS = 7 * 24 * 3600;

const hashOf = (url: string): string => createHash('sha256').update(url).digest('hex').slice(0, 24);

/**
 * What WhatsApp holds for a file, prepared once per number and kind of target for a day. The value carries the file's
 * key, so it is stored encrypted. An entry that cannot be read is prepared again.
 */
export async function preparedFor(
  redis: Redis,
  keys: Keys,
  ref: { announcementId: string; url: string; audience: MediaAudience },
  prepare: () => Promise<string>,
): Promise<string> {
  const key = keys.media(ref.announcementId, hashOf(ref.url), ref.audience);
  const cached = await redis.get(key);
  if (cached) {
    try {
      return decryptSecret(cached);
    } catch {
      await redis.del(key);
    }
  }
  const pointer = await prepare();
  await redis.set(key, encryptSecret(pointer), 'EX', MEDIA_SECONDS);
  return pointer;
}

/** The parts of a delivery already sent, so a retried job carries on and never sends one twice. */
export async function partsDone(
  redis: Redis,
  keys: Keys,
  announcementId: string,
  channelId: string,
): Promise<Map<string, string>> {
  return new Map(Object.entries(await redis.hgetall(keys.parts(announcementId, channelId))));
}

export async function markPartDone(
  redis: Redis,
  keys: Keys,
  ref: { announcementId: string; channelId: string; partId: string; messageId: string },
): Promise<void> {
  const key = keys.parts(ref.announcementId, ref.channelId);
  await redis.hset(key, ref.partId, ref.messageId);
  await redis.expire(key, PARTS_SECONDS);
}
