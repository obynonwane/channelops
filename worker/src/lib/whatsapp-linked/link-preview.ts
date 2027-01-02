import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { safeFetch } from '../safe-fetch.js';
import type { OutgoingPreview } from './engine.js';
import { thumbnailOf } from './thumbnail.js';

/** A card for a link, as cached: what the page says, with the address it was fetched from. */
type Card = { url: string; title: string; description?: string; image?: string };

const isText = (v: unknown): v is string => typeof v === 'string';

function asCard(value: unknown): Card | null {
  const v = value as Record<string, unknown> | null;
  if (!v || !isText(v['url']) || !isText(v['title'])) return null;
  const optional = [v['description'], v['image']].every((x) => x === undefined || isText(x));
  return optional ? (v as Card) : null;
}

const PAGE_MS = 3000;
const PAGE_BYTES = 512 * 1024;
const IMAGE_BYTES = 1024 * 1024;
const FETCH = { followRedirects: true, standardPortsOnly: true } as const;

const ADDRESS = /https?:\/\/[^\s<>"']+/i;
const MARKS = /[.,;:!?'"*_~]+$/;

/** Drops what follows a link in running text: punctuation, formatting marks, and a closing bracket the link does not open. */
function trimmed(address: string): string {
  let out = address;
  for (;;) {
    const next = out.replace(MARKS, '').replace(/([)\]}])$/, (whole, close: string) => {
      const open = { ')': '(', ']': '[', '}': '{' }[close] ?? '';
      return out.split(close).length > out.split(open).length ? '' : whole;
    });
    if (next === out) return out;
    out = next;
  }
}

/** The first address in a text that can get a preview, as it is typed: https, on the standard port. Null when there is none. */
export function firstLink(text: string): string | null {
  const found = ADDRESS.exec(text)?.[0];
  if (!found) return null;
  const typed = trimmed(found);
  try {
    const url = new URL(typed);
    return url.protocol === 'https:' && (url.port === '' || url.port === '443') ? typed : null;
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function codePoint(code: number, whole: string): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (whole, hex: string) => codePoint(parseInt(hex, 16), whole))
    .replace(/&#(\d+);/g, (whole, dec: string) => codePoint(Number(dec), whole))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/\s+/g, ' ')
    .trim();
}

function attributesOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[(m[1] ?? '').toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return out;
}

export type PageTags = { title: string; description: string; image: string };

function metaTags(html: string): Record<string, string> {
  const meta: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const a = attributesOf(tag);
    const key = (a['property'] ?? a['name'] ?? '').toLowerCase();
    if (key && a['content'] !== undefined && !(key in meta)) meta[key] = a['content'];
  }
  return meta;
}

const firstOf = (meta: Record<string, string>, keys: string[]): string =>
  decode(keys.map((k) => meta[k]).find((v) => v !== undefined && v !== '') ?? '');

/** The title, description and picture address a page declares, from its Open Graph tags and then its plain tags. */
export function readTags(html: string, pageUrl: string): PageTags {
  const meta = metaTags(html);
  const plainTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  meta['title'] = plainTitle;
  return {
    title: firstOf(meta, ['og:title', 'title']).slice(0, 200),
    description: firstOf(meta, ['og:description', 'description']).slice(0, 300),
    image: absoluteHttps(firstOf(meta, ['og:image', 'og:image:secure_url']), pageUrl),
  };
}

function absoluteHttps(address: string, base: string): string {
  if (!address) return '';
  try {
    const url = new URL(address, base);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

const startsWith = (data: Buffer, text: string, at = 0): boolean =>
  data.subarray(at, at + text.length).toString('latin1') === text;

/** True for the picture types a card can carry, judged by the bytes and not by what the server says. */
function isPicture(data: Buffer): boolean {
  return (
    (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) ||
    (data[0] === 0x89 && startsWith(data, 'PNG', 1)) ||
    startsWith(data, 'GIF8') ||
    (startsWith(data, 'RIFF') && startsWith(data, 'WEBP', 8))
  );
}

async function pictureOf(address: string): Promise<string | undefined> {
  if (!address) return undefined;
  try {
    const res = await safeFetch(address, { ...FETCH, timeoutMs: PAGE_MS, maxBytes: IMAGE_BYTES });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return undefined;
    const data = Buffer.from(await res.arrayBuffer());
    if (!isPicture(data)) return undefined;
    return (await thumbnailOf(data, 'image'))?.toString('base64');
  } catch {
    return undefined;
  }
}

/** The page's text in the character set its header names, or UTF-8 when it names none we know. */
async function textOf(res: Response): Promise<string> {
  const label = /charset=["']?([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';
  const bytes = await res.arrayBuffer();
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Fetches a page and builds its card. Null when the page is refused, is not HTML, has no title, or does not answer in time. */
export async function fetchPreview(url: string): Promise<Card | null> {
  try {
    const res = await safeFetch(url, { ...FETCH, timeoutMs: PAGE_MS, maxBytes: PAGE_BYTES, truncate: true });
    if (!res.ok || !(res.headers.get('content-type') ?? '').toLowerCase().includes('text/html')) return null;
    const tags = readTags(await textOf(res), url);
    if (!tags.title) return null;
    const image = await pictureOf(tags.image);
    return {
      url,
      title: tags.title,
      ...(tags.description ? { description: tags.description } : {}),
      ...(image ? { image } : {}),
    };
  } catch {
    return null;
  }
}

const FOUND_SECONDS = 6 * 3600;
const MISSED_SECONDS = 10 * 60;
const NONE = 'none';
const WAIT_MS = 8000;

async function cachedCard(redis: Redis, key: string): Promise<Card | null | undefined> {
  const raw = await redis.get(key);
  if (raw === null) return undefined;
  if (raw === NONE) return null;
  try {
    return asCard(JSON.parse(raw)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Only one job fetches a link at a time; the others wait a few seconds for its answer, then fetch themselves. */
async function waitForCard(redis: Redis, key: string): Promise<Card | null | undefined> {
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const found = await cachedCard(redis, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

async function shared(redis: Redis, url: string): Promise<Card | null> {
  const key = `og:preview:${createHash('sha256').update(url).digest('hex')}`;
  const found = await cachedCard(redis, key);
  if (found !== undefined) return found;
  const mine = (await redis.set(`${key}:lock`, '1', 'EX', 15, 'NX')) === 'OK';
  if (!mine) {
    const waited = await waitForCard(redis, key);
    if (waited !== undefined) return waited;
  }
  const preview = await fetchPreview(url);
  await redis
    .set(key, preview ? JSON.stringify(preview) : NONE, 'EX', preview ? FOUND_SECONDS : MISSED_SECONDS)
    .catch(() => undefined);
  if (mine) await redis.del(`${key}:lock`).catch(() => undefined);
  return preview;
}

/**
 * The card for the first link in a text, fetched once and shared by every target that gets the text. A link that gave
 * nothing is not tried again for ten minutes. It never throws: no card means the text goes out without one.
 */
export async function previewFor(redis: Redis, text: string): Promise<OutgoingPreview | null> {
  const typed = firstLink(text);
  if (!typed) return null;
  try {
    const card = await shared(redis, new URL(typed).toString());
    return card ? { ...card, matchedText: typed } : null;
  } catch {
    return null;
  }
}
