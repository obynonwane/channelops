import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { Redis } from 'ioredis';
import {
  downloadFile,
  FileProblem,
  FileTooLarge,
  markPartDone,
  mediaProblem,
  partsDone,
  partsOf,
  preparedFor,
  type Attachment,
} from '../lib/whatsapp-linked/media.js';
import { thumbnailOf } from '../lib/whatsapp-linked/thumbnail.js';
import { resolveSettings } from '../lib/whatsapp-linked/settings.js';
import { walKeys } from '../lib/whatsapp-linked/keys.js';

const settings = resolveSettings([], '00000000-0000-4000-8000-000000000001', true);
const att = (name: string, mimeType: string, kind: Attachment['kind'], size = 10): Attachment => ({
  url: `https://files.test/${name}`,
  name,
  mimeType,
  size,
  kind,
});
const PHOTO = att('a.jpg', 'image/jpeg', 'image');
const PDF = att('b.pdf', 'application/pdf', 'document');
const VOICE = att('c.ogg', 'audio/ogg', 'voice');
const MP3 = att('d.mp3', 'audio/mpeg', 'audio');

describe('the messages of a send', () => {
  it('is the text alone when there is no file', () => {
    expect(partsOf('Hi', [])).toEqual([{ id: 'text', index: null, caption: 'Hi' }]);
  });

  it('captions the first photo, video or document with the text and leaves the others bare', () => {
    expect(partsOf('Hi', [PDF, PHOTO])).toEqual([
      { id: 'file:0', index: 0, caption: 'Hi' },
      { id: 'file:1', index: 1, caption: '' },
    ]);
  });

  it('sends the text first, as its own message, when the first file is audio or a voice note', () => {
    for (const first of [VOICE, MP3]) {
      expect(partsOf('Hi', [first, PHOTO]).map((p) => p.id)).toEqual(['text', 'file:0', 'file:1']);
    }
  });

  it('sends a text too long for a caption first, as its own message', () => {
    expect(partsOf('x'.repeat(1024), [PHOTO])[0]?.id).toBe('file:0');
    expect(partsOf('x'.repeat(1025), [PHOTO]).map((p) => [p.id, p.caption.length])).toEqual([
      ['text', 1025],
      ['file:0', 0],
    ]);
  });

  it('sends only the files when there is no text', () => {
    expect(partsOf('', [VOICE]).map((p) => p.id)).toEqual(['file:0']);
  });
});

describe('what a group or a channel can take', () => {
  const group = { name: 'Team', isChannel: false };
  const channel = { name: 'News', isChannel: true };

  it('takes every supported kind in a group', () => {
    expect(mediaProblem([PHOTO, PDF, VOICE, MP3], group, settings)).toBeNull();
  });

  it('takes photos and videos in a channel and names the file it refuses', () => {
    expect(mediaProblem([PHOTO, att('v.mp4', 'video/mp4', 'video')], channel, settings)).toBeNull();
    expect(mediaProblem([PDF], channel, settings)).toBe(
      'Channel News takes photos and videos only. Remove b.pdf or choose groups instead.',
    );
  });

  it('takes a voice note only as OGG', () => {
    expect(mediaProblem([att('e.mp3', 'audio/mpeg', 'voice')], group, settings)).toBe(
      'e.mp3 cannot be sent as a voice note. A voice note must be an OGG audio file.',
    );
  });

  it('refuses a type a linked number cannot send', () => {
    expect(mediaProblem([att('x.gif', 'image/gif', 'image')], group, settings)).toMatch(/x\.gif cannot be sent/);
  });

  it('refuses a file over its limit, with the limit in the words', () => {
    expect(mediaProblem([att('big.jpg', 'image/jpeg', 'image', 17 * 1048576)], group, settings)).toBe(
      'big.jpg is larger than the 16 MB limit for this kind of file.',
    );
    expect(mediaProblem([att('ok.pdf', 'application/pdf', 'document', 90 * 1048576)], group, settings)).toBeNull();
  });
});

describe('reading a stored file', () => {
  it('returns its bytes, and refuses one over the limit by its header or by what arrived', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))),
    );
    expect((await downloadFile(PHOTO, 10)).length).toBe(3);
    await expect(downloadFile(PHOTO, 2)).rejects.toBeInstanceOf(FileTooLarge);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { headers: { 'content-length': '99' } })),
    );
    await expect(downloadFile(PHOTO, 50)).rejects.toBeInstanceOf(FileTooLarge);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 404 })),
    );
    await expect(downloadFile(PHOTO, 50)).rejects.toThrow(/could not be read from storage/);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );
    await expect(downloadFile(PHOTO, 50)).rejects.toBeInstanceOf(FileProblem);
    vi.unstubAllGlobals();
  });
});

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasFfmpeg)('thumbnails', () => {
  it('makes a small JPEG from a photo, and gives nothing for bytes that are not a picture', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const thumb = await thumbnailOf(png, 'image');
    expect(thumb?.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(await thumbnailOf(Buffer.from('not a picture'), 'video')).toBeNull();
    expect(await thumbnailOf(Buffer.from('ffconcat version 1.0\nfile /etc/hosts\n'), 'image')).toBeNull();
    expect(await thumbnailOf(Buffer.from('#EXTM3U\n#EXTINF:1,\nfile:///etc/hosts\n'), 'image')).toBeNull();
  });
});

describe.skipIf(!process.env['REDIS_URL'])('what is kept in Redis for a number', () => {
  const org = '00000000-0000-4000-8000-0000000000aa';
  const conn = '00000000-0000-4000-8000-0000000000bb';
  const keys = walKeys(org, conn);
  const ann = '00000000-0000-4000-8000-0000000000cc';

  it('prepares a file once per kind of target, and stores what it gets encrypted', async () => {
    const redis = new Redis(process.env['REDIS_URL']!);
    const prepare = vi.fn(async () => 'secret-media-pointer');
    const ref = { announcementId: ann, url: 'https://files.test/a.jpg', audience: 'group' as const };
    expect(await preparedFor(redis, keys, ref, prepare)).toBe('secret-media-pointer');
    expect(await preparedFor(redis, keys, ref, prepare)).toBe('secret-media-pointer');
    expect(prepare).toHaveBeenCalledTimes(1);
    await preparedFor(redis, keys, { ...ref, audience: 'channel' }, prepare);
    expect(prepare).toHaveBeenCalledTimes(2);
    await preparedFor(redis, keys, { ...ref, url: 'https://files.test/other.jpg' }, prepare);
    expect(prepare).toHaveBeenCalledTimes(3);
    const stored = await redis.get(
      keys.media(ann, (await redis.keys(`${keys.prefix}:media:*`))[0]!.split(':')[5]!, 'group'),
    );
    expect(stored).not.toContain('secret-media-pointer');
    expect(await redis.ttl((await redis.keys(`${keys.prefix}:media:*`))[0]!)).toBeGreaterThan(80_000);
    await redis.set((await redis.keys(`${keys.prefix}:media:*`))[0]!, 'garbage');
    await preparedFor(redis, keys, ref, prepare);
    await redis.del(...(await redis.keys(`${keys.prefix}:*`)));
    await redis.quit();
  });

  it('remembers the parts already sent for a week', async () => {
    const redis = new Redis(process.env['REDIS_URL']!);
    const channel = '00000000-0000-4000-8000-0000000000dd';
    expect([...(await partsDone(redis, keys, ann, channel))]).toEqual([]);
    await markPartDone(redis, keys, {
      announcementId: ann,
      channelId: channel,
      partId: 'file:0',
      messageId: 'wamid-1',
    });
    expect([...(await partsDone(redis, keys, ann, channel))]).toEqual([['file:0', 'wamid-1']]);
    expect(await redis.ttl(keys.parts(ann, channel))).toBeGreaterThan(600_000);
    await redis.del(keys.parts(ann, channel));
    await redis.quit();
  });
});
