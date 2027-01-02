export type AttachmentKind = 'image' | 'video' | 'audio' | 'voice' | 'document';

export type AttachmentDetail = { url: string; name: string; mimeType: string; size: number; kind: AttachmentKind };

type Sendable = Exclude<AttachmentKind, 'voice'>;

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The files a linked WhatsApp number can send. */
const SENDABLE: Record<string, Sendable> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'video/mp4': 'video',
  'audio/mpeg': 'audio',
  'audio/ogg': 'audio',
  'application/pdf': 'document',
  [DOCX]: 'document',
  [XLSX]: 'document',
  'text/calendar': 'document',
};

/** Accepted for the other platforms; a linked number does not send them. */
const OTHER_PLATFORMS = new Set(['image/gif', 'text/plain']);

export const OTHER_PLATFORMS_MAX_BYTES = 25 * 1024 * 1024;

export const MEDIA_LIMIT_MB = { image: 16, video: 64, audio: 16, document: 100 } as const;
export type MediaLimits = Record<Sendable, number>;

export const ACCEPTED_LIST = 'JPG, PNG, WebP, MP4, MP3, OGG, PDF, DOCX, XLSX, ICS, GIF or TXT';

const BY_EXTENSION: Record<string, string> = {
  ics: 'text/calendar',
  pdf: 'application/pdf',
  docx: DOCX,
  xlsx: XLSX,
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
};

/** Browsers often send no type, or a generic one, for calendar and Office files; the extension then decides. */
export function effectiveType(fileName: string, sentType: string): string {
  if (sentType && sentType !== 'application/octet-stream') return sentType;
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  return BY_EXTENSION[ext] ?? sentType;
}

export function isAccepted(mimeType: string): boolean {
  return mimeType in SENDABLE || OTHER_PLATFORMS.has(mimeType);
}

export function isSendableOnLinked(mimeType: string): boolean {
  return mimeType in SENDABLE;
}

export function kindOf(mimeType: string, voice = false): AttachmentKind | null {
  const kind = SENDABLE[mimeType];
  if (!kind) return null;
  return kind === 'audio' && voice && mimeType === 'audio/ogg' ? 'voice' : kind;
}

export function voiceProblem(mimeType: string, voice: boolean): string | null {
  if (!voice || mimeType === 'audio/ogg') return null;
  return 'A voice note must be an OGG audio file. Send this file as audio instead, or convert it to OGG.';
}

/** The largest size in bytes for a file of this type. */
export function maxBytes(mimeType: string, limits: MediaLimits): number {
  const kind = SENDABLE[mimeType];
  return kind ? limits[kind] * 1024 * 1024 : OTHER_PLATFORMS_MAX_BYTES;
}

const startsWith = (head: Uint8Array, bytes: number[], at = 0): boolean => bytes.every((b, i) => head[at + i] === b);
const ascii = (head: Uint8Array, text: string, at = 0): boolean =>
  [...text].every((ch, i) => head[at + i] === ch.charCodeAt(0));

const SIGNATURES: Record<string, (head: Uint8Array) => boolean> = {
  'image/jpeg': (h) => startsWith(h, [0xff, 0xd8, 0xff]),
  'image/png': (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47]),
  'image/gif': (h) => ascii(h, 'GIF8'),
  'image/webp': (h) => ascii(h, 'RIFF') && ascii(h, 'WEBP', 8),
  'video/mp4': (h) => ascii(h, 'ftyp', 4),
  'audio/mpeg': (h) => ascii(h, 'ID3') || (h[0] === 0xff && ((h[1] ?? 0) & 0xe0) === 0xe0),
  'audio/ogg': (h) => ascii(h, 'OggS'),
  'application/pdf': (h) => ascii(h, '%PDF'),
  [DOCX]: (h) => startsWith(h, [0x50, 0x4b, 0x03, 0x04]),
  [XLSX]: (h) => startsWith(h, [0x50, 0x4b, 0x03, 0x04]),
  'text/calendar': (h) =>
    new TextDecoder()
      .decode(h)
      .replace(/^\uFEFF/, '')
      .trimStart()
      .toUpperCase()
      .startsWith('BEGIN:VCALENDAR'),
};

/** True when the first bytes of the file agree with the type it claims, so a renamed file is not taken at its word. */
export function bytesMatch(mimeType: string, head: Uint8Array): boolean {
  return SIGNATURES[mimeType]?.(head) ?? true;
}

const CHANNEL_KINDS: AttachmentKind[] = ['image', 'video'];

/** Plain reasons a chosen linked group or channel cannot take these files; empty when all can. */
export function targetProblems(
  attachments: Pick<AttachmentDetail, 'name' | 'mimeType' | 'kind'>[],
  target: { name: string; isChannel: boolean },
): string[] {
  const problems: string[] = [];
  for (const a of attachments) {
    if (!isSendableOnLinked(a.mimeType)) {
      problems.push(
        `${a.name} cannot be sent from a linked WhatsApp number. Use a photo, a video, audio, or a PDF, Word, Excel or calendar file.`,
      );
    } else if (target.isChannel && !CHANNEL_KINDS.includes(a.kind)) {
      problems.push(`Channel ${target.name} takes photos and videos only. Remove ${a.name} or choose groups instead.`);
    }
  }
  return problems;
}
