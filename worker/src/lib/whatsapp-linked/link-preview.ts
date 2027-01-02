import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { safeFetch } from '../safe-fetch.js';
import { thumbnailOf } from './thumbnail.js';

/** A card for a link: the title and description of its page and a small JPEG (base64) of its picture. */
export type LinkPreview = { url: string; title: string; description?: string; image?: string };

const PAGE_MS = 3000;
const PAGE_BYTES = 512 * 1024;
const IMAGE_BYTES = 1024 * 1024;
const FETCH = { followRedirects: true, standardPortsOnly: true } as const;

const ADDRESS = /https?:\/\/[^\s<>"']+/i;
const TRAILING = /[.,;:!?)\]}'"]+$/;

/** The first address in a text that can get a preview: https, on the standard port. Null when there is none. */
export function firstLink(text: string): string | null {
  const found = ADDRESS.exec(text)?.[0]?.replace(TRAILING, '');
  if (!found) return null;
  try {
    const url = new URL(found);
    return url.protocol === 'https:' && (url.port === '' || url.port === '443') ? url.toString() : null;
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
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

async function pictureOf(address: string): Promise<string | undefined> {
  if (!address) return undefined;
  try {
    const res = await safeFetch(address, { ...FETCH, timeoutMs: PAGE_MS, maxBytes: IMAGE_BYTES });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return undefined;
    const thumb = await thumbnailOf(Buffer.from(await res.arrayBuffer()), 'image');
    return thumb?.toString('base64');
  } catch {
    return undefined;
  }
}

/** Fetches a page and builds its card. Null when the page is refused, is not HTML, has no title, or does not answer in time. */
export async function fetchPreview(url: string): Promise<LinkPreview | null> {
  try {
    const res = await safeFetch(url, { ...FETCH, timeoutMs: PAGE_MS, maxBytes: PAGE_BYTES, truncate: true });
    if (!res.ok || !(res.headers.get('content-type') ?? '').toLowerCase().includes('text/html')) return null;
    const tags = readTags(await res.text(), url);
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

/**
 * The card for the first link in a text, fetched once and shared by every target that gets the text. A link that gave
 * nothing is not tried again for ten minutes. It never throws: no card means the text goes out without one.
 */
export async function previewFor(redis: Redis, text: string): Promise<LinkPreview | null> {
  const url = firstLink(text);
  if (!url) return null;
  const key = `og:preview:${createHash('sha256').update(url).digest('hex')}`;
  try {
    const cached = await redis.get(key);
    if (cached) return cached === NONE ? null : (JSON.parse(cached) as LinkPreview);
    const preview = await fetchPreview(url);
    await redis.set(key, preview ? JSON.stringify(preview) : NONE, 'EX', preview ? FOUND_SECONDS : MISSED_SECONDS);
    return preview;
  } catch {
    return null;
  }
}
