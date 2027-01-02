import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Redis } from 'ioredis';

const h = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock('../lib/safe-fetch.js', () => ({ safeFetch: h.safeFetch }));

import { fetchPreview, firstLink, previewFor, readTags } from '../lib/whatsapp-linked/link-preview.js';

const html = (body: string, type = 'text/html; charset=utf-8') =>
  new Response(body, { status: 200, headers: { 'content-type': type } });

beforeEach(() => h.safeFetch.mockReset());

describe('the link a text gets a card for', () => {
  it('is the first address, without the punctuation after it', () => {
    expect(firstLink('Read https://example.com/post. Then https://other.com')).toBe('https://example.com/post');
    expect(firstLink('(see https://example.com/a?b=1&c=2)')).toBe('https://example.com/a?b=1&c=2');
  });

  it('ignores http, a port that is not standard, and a text with no address', () => {
    expect(firstLink('http://example.com')).toBeNull();
    expect(firstLink('https://example.com:8443/x')).toBeNull();
    expect(firstLink('https://example.com:443/x')).toBe('https://example.com:443/x'.replace(':443', ''));
    expect(firstLink('no links here')).toBeNull();
    expect(firstLink('ftp://example.com')).toBeNull();
  });
});

describe('reading the tags of a page', () => {
  it('prefers the Open Graph tags, whatever the quote style and attribute order', () => {
    const tags = readTags(
      `<head><title>Plain</title><meta name="description" content="Plain d">
       <meta content='Big &amp; bold' property='og:title'><meta property=og:description content="Full &#39;story&#39;">
       <meta property="og:image" content="/cover.png"></head>`,
      'https://example.com/post',
    );
    expect(tags).toEqual({
      title: 'Big & bold',
      description: "Full 'story'",
      image: 'https://example.com/cover.png',
    });
  });

  it('falls back to the title and description tags, and ignores a picture that is not https', () => {
    const tags = readTags(
      '<title> Hello\n world </title><meta name="description" content="About"><meta property="og:image" content="http://cdn.test/a.jpg">',
      'https://example.com',
    );
    expect(tags).toEqual({ title: 'Hello world', description: 'About', image: '' });
  });

  it('keeps a long title and description short', () => {
    const tags = readTags(
      `<title>${'t'.repeat(500)}</title><meta name="description" content="${'d'.repeat(900)}">`,
      'https://x.test',
    );
    expect([tags.title.length, tags.description.length]).toEqual([200, 300]);
  });
});

describe('fetching a card', () => {
  it('builds it from the page, asking for standard ports and following redirects', async () => {
    h.safeFetch.mockResolvedValueOnce(
      html('<meta property="og:title" content="Hi"><meta property="og:description" content="There">'),
    );
    expect(await fetchPreview('https://example.com/x')).toEqual({
      url: 'https://example.com/x',
      title: 'Hi',
      description: 'There',
    });
    expect(h.safeFetch).toHaveBeenCalledWith(
      'https://example.com/x',
      expect.objectContaining({
        followRedirects: true,
        standardPortsOnly: true,
        timeoutMs: 3000,
        maxBytes: 524288,
        truncate: true,
      }),
    );
  });

  it('gives nothing for a page that is not HTML, has no title, fails, or is refused', async () => {
    h.safeFetch.mockResolvedValueOnce(html('{"a":1}', 'application/json'));
    expect(await fetchPreview('https://example.com/a')).toBeNull();
    h.safeFetch.mockResolvedValueOnce(html('<p>no title</p>'));
    expect(await fetchPreview('https://example.com/b')).toBeNull();
    h.safeFetch.mockResolvedValueOnce(new Response('gone', { status: 404, headers: { 'content-type': 'text/html' } }));
    expect(await fetchPreview('https://example.com/c')).toBeNull();
    h.safeFetch.mockRejectedValueOnce(new Error('That address is not allowed'));
    expect(await fetchPreview('https://example.com/d')).toBeNull();
  });

  it('still gives the card when its picture cannot be fetched', async () => {
    h.safeFetch
      .mockResolvedValueOnce(html('<title>T</title><meta property="og:image" content="https://cdn.test/a.jpg">'))
      .mockRejectedValueOnce(new Error('too large'));
    expect(await fetchPreview('https://example.com/e')).toEqual({ url: 'https://example.com/e', title: 'T' });
  });

  it('asks for the picture with the smaller size cap and takes only an image type', async () => {
    h.safeFetch
      .mockResolvedValueOnce(html('<title>T</title><meta property="og:image" content="https://cdn.test/a.jpg">'))
      .mockResolvedValueOnce(new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    expect(await fetchPreview('https://example.com/f')).toEqual({ url: 'https://example.com/f', title: 'T' });
    expect(h.safeFetch).toHaveBeenLastCalledWith(
      'https://cdn.test/a.jpg',
      expect.objectContaining({ maxBytes: 1048576 }),
    );
  });
});

describe.skipIf(!process.env['REDIS_URL'])('sharing a card between targets', () => {
  it('fetches a link once for many texts, and a link that gave nothing is not tried again for ten minutes', async () => {
    const redis = new Redis(process.env['REDIS_URL']!);
    const good = `https://example.com/${Date.now()}-good`;
    const bad = `https://example.com/${Date.now()}-bad`;
    h.safeFetch.mockImplementation(async (url: string) =>
      url === good
        ? html('<title>Good</title>')
        : new Response('no', { status: 500, headers: { 'content-type': 'text/html' } }),
    );
    for (let i = 0; i < 3; i++) expect((await previewFor(redis, `Read ${good}`))?.title).toBe('Good');
    for (let i = 0; i < 3; i++) expect(await previewFor(redis, `Read ${bad}`)).toBeNull();
    expect(h.safeFetch).toHaveBeenCalledTimes(2);
    const keys = await redis.keys('og:preview:*');
    const ttls = await Promise.all(keys.map((k) => redis.ttl(k)));
    expect(ttls.some((t) => t > 20_000 && t <= 21_600)).toBe(true);
    expect(ttls.some((t) => t > 500 && t <= 600)).toBe(true);
    await redis.del(...keys);
    await redis.quit();
  });

  it('does not fetch for a text with no link, and never throws when Redis or the fetch fails', async () => {
    const redis = new Redis(process.env['REDIS_URL']!);
    expect(await previewFor(redis, 'Hello team')).toBeNull();
    expect(h.safeFetch).not.toHaveBeenCalled();
    await redis.quit();
    expect(await previewFor(redis, 'https://example.com/x')).toBeNull();
  });
});
