import {
  effectiveType,
  kindOf,
  voiceProblem,
  type AttachmentDetail,
  type AttachmentKind,
} from '../lib/attachment-kinds.js';
import { headObject, keyFromUrl, storageConfigured } from '../lib/object-storage.js';

export type AttachmentInput = { url: string; voice?: boolean | undefined };

/** The files a request asks to attach: `attachments` when given, else the plain list of addresses. */
export function attachmentInputs(body: {
  attachments?: AttachmentInput[] | undefined;
  attachmentUrls?: string[] | undefined;
}): AttachmentInput[] | undefined {
  if (body.attachments) return body.attachments;
  return body.attachmentUrls?.map((url) => ({ url }));
}

const nameOf = (address: string, key: string | null): string => {
  const last = (key ?? address).split('/').pop() ?? address;
  const plain = last.replace(/^\d+_/, '');
  try {
    return decodeURIComponent(plain);
  } catch {
    return plain;
  }
};

/** Details for addresses saved before the details were kept: what the address itself tells us, size unknown. */
export function detailsFromAddresses(urls: string[]): AttachmentDetail[] {
  return urls.map((url) => {
    const name = nameOf(url, keyFromUrl(url));
    const mimeType = effectiveType(name, '');
    return { url, name, mimeType, size: 0, kind: kindOf(mimeType) ?? fallbackKind(mimeType) };
  });
}

function fallbackKind(mimeType: string): AttachmentKind {
  return mimeType.startsWith('image/') ? 'image' : 'document';
}

export type Described = { ok: true; details: AttachmentDetail[] } | { ok: false; error: string };

const UNKNOWN_FILE = { contentType: '', size: 0, name: null };

async function describeOne(input: AttachmentInput): Promise<AttachmentDetail | { error: string }> {
  const key = keyFromUrl(input.url);
  const stored = (key && storageConfigured() ? await headObject(key) : null) ?? UNKNOWN_FILE;
  const name = stored.name ?? nameOf(input.url, key);
  const mimeType = effectiveType(name, stored.contentType);
  const voice = input.voice === true;
  const problem = voiceProblem(mimeType, voice);
  if (problem) return { error: problem };
  return { url: input.url, name, mimeType, size: stored.size, kind: kindOf(mimeType, voice) ?? fallbackKind(mimeType) };
}

/**
 * The name, type, size and kind of each file, read from the stored file and not from the request, so a client cannot
 * claim a size or type the file does not have. A file outside our storage, or storage not set up, keeps what its
 * address tells us and a size of 0 (unknown).
 */
export async function describeAttachments(
  inputs: AttachmentInput[],
  known: AttachmentDetail[] = [],
): Promise<Described> {
  const details: AttachmentDetail[] = [];
  for (const input of inputs) {
    const already = known.find((k) => k.url === input.url);
    const one = already && input.voice === undefined ? already : await describeOne(input);
    if ('error' in one) return { ok: false, error: one.error };
    details.push(one);
  }
  return { ok: true, details };
}

type Values = { attachmentUrls: string[]; attachments: AttachmentDetail[] };
export type AttachmentChange =
  { error: string; values?: undefined } | { error?: undefined; values: Values | undefined };

/** What to save for the files a request names (nothing when it names none), or the plain reason they cannot be saved. */
export async function attachmentChange(
  inputs: AttachmentInput[] | undefined,
  known: AttachmentDetail[] = [],
): Promise<AttachmentChange> {
  if (!inputs) return { values: undefined };
  const described = await describeAttachments(inputs, known);
  if (!described.ok) return { error: described.error };
  return { values: { attachmentUrls: described.details.map((d) => d.url), attachments: described.details } };
}

export const addressesOf = (inputs: AttachmentInput[] | undefined): string[] | undefined => inputs?.map((i) => i.url);
