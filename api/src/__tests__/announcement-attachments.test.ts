/** Uploaded files carry their name, type, size and kind onto the announcement. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, audiences, channels, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { removeTestOrg, signUpTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

const HOST = 'https://files.channelops.test';
const puts: string[] = [];
const STORED: Record<string, { contentType: string; size: number }> = {
  pdf: { contentType: 'application/pdf', size: 1234 },
  ogg: { contentType: 'audio/ogg', size: 2000 },
  mp3: { contentType: 'audio/mpeg', size: 3000 },
  mp4: { contentType: 'video/mp4', size: 4000 },
};

vi.mock('../lib/object-storage.js', async (original) => ({
  ...(await original<typeof import('../lib/object-storage.js')>()),
  getR2Client: () => ({ send: async (cmd: { input: { Key: string } }) => (puts.push(cmd.input.Key), {}) }),
  headObject: async (key: string) => {
    const found = STORED[key.split('.').pop() ?? ''];
    return found ? { ...found, name: key.includes('Plan_Q1') ? 'Plan Q1.pdf' : null } : null;
  },
}));

let org: TestOrg;
const urlOf = (name: string, orgId = org.orgId) => `${HOST}/attachments/${orgId}/abc/1700000000000_${name}`;

const create = (body: Record<string, unknown>) =>
  org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Draft', source: 'Hello', ...body });
type Created = { announcement: { id: string }; warnings: { code: string }[]; error?: string };
const saved = async (id: string) => (await getDb().select().from(announcements).where(eq(announcements.id, id)))[0]!;

beforeAll(async () => {
  vi.stubEnv('R2_ACCOUNT_ID', 'acct');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('R2_BUCKET_NAME', 'bucket');
  vi.stubEnv('R2_PUBLIC_URL', HOST);
  org = await signUpTestOrg('attach-details');
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await getDb().delete(announcements).where(eq(announcements.orgId, org.orgId));
  await getDb().delete(audiences).where(eq(audiences.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('what an announcement remembers about its files', () => {
  it('stores the name, type, size and kind read from the stored file, and keeps the address list', async () => {
    const res = await create({ attachments: [{ url: urlOf('report.pdf') }, { url: urlOf('clip.mp4') }] });
    expect(res.status).toBe(201);
    const row = await saved(((await res.json()) as Created).announcement.id);
    expect(row.attachments).toEqual([
      { url: urlOf('report.pdf'), name: 'report.pdf', mimeType: 'application/pdf', size: 1234, kind: 'document' },
      { url: urlOf('clip.mp4'), name: 'clip.mp4', mimeType: 'video/mp4', size: 4000, kind: 'video' },
    ]);
    expect(row.attachmentUrls).toEqual([urlOf('report.pdf'), urlOf('clip.mp4')]);
  });

  it('fills the details in when only the list of addresses is sent', async () => {
    const res = await create({ attachmentUrls: [urlOf('report.pdf')] });
    const row = await saved(((await res.json()) as Created).announcement.id);
    expect(row.attachments).toMatchObject([{ name: 'report.pdf', size: 1234, kind: 'document' }]);
  });

  it('makes an OGG file a voice note when asked, and refuses an MP3 as a voice note', async () => {
    const ok = await create({ attachments: [{ url: urlOf('note.ogg'), voice: true }] });
    expect((await saved(((await ok.json()) as Created).announcement.id)).attachments[0]?.kind).toBe('voice');
    const refused = await create({ attachments: [{ url: urlOf('song.mp3'), voice: true }] });
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as Created).error).toMatch(/OGG/);
  });

  it('refuses another organisation’s folder and saves nothing', async () => {
    const before = await getDb().select().from(announcements).where(eq(announcements.orgId, org.orgId));
    const other = '00000000-0000-4000-8000-000000000000';
    const res = await create({ attachments: [{ url: urlOf('report.pdf', other) }] });
    expect(res.status).toBe(400);
    expect(await getDb().select().from(announcements).where(eq(announcements.orgId, org.orgId))).toHaveLength(
      before.length,
    );
  });

  it('replaces the details when the draft is saved with other files, and clears them with an empty list', async () => {
    const id = ((await (await create({ attachments: [{ url: urlOf('report.pdf') }] })).json()) as Created).announcement
      .id;
    const patch = (body: unknown) => org.call('PATCH', `/api/announcements/${id}`, body);
    expect((await patch({ attachments: [{ url: urlOf('clip.mp4') }] })).status).toBe(200);
    expect((await saved(id)).attachments).toMatchObject([{ kind: 'video' }]);
    expect((await patch({ attachments: [] })).status).toBe(200);
    const row = await saved(id);
    expect([row.attachments, row.attachmentUrls]).toEqual([[], []]);
  });

  it('keeps the original file name the upload stored, not the cleaned one in the address', async () => {
    const res = await create({ attachments: [{ url: urlOf('Plan_Q1.pdf') }] });
    expect((await saved(((await res.json()) as Created).announcement.id)).attachments[0]?.name).toBe('Plan Q1.pdf');
  });

  it('keeps a saved voice note as a voice note when the draft is saved again with the addresses only', async () => {
    const id = ((await (await create({ attachments: [{ url: urlOf('note.ogg'), voice: true }] })).json()) as Created)
      .announcement.id;
    const res = await org.call('PATCH', `/api/announcements/${id}`, { attachmentUrls: [urlOf('note.ogg')] });
    expect(res.status).toBe(200);
    expect((await saved(id)).attachments[0]?.kind).toBe('voice');
  });

  it('guesses a photo from its extension when the stored file cannot be read, and never answers 500 for a bad %', async () => {
    const unknown = await create({ attachments: [{ url: urlOf('photo.jpg') }] });
    expect(unknown.status).toBe(201);
    expect((await saved(((await unknown.json()) as Created).announcement.id)).attachments[0]).toMatchObject({
      mimeType: 'image/jpeg',
      kind: 'image',
    });
    const bad = await create({ attachments: [{ url: urlOf('%zz.pdf') }] });
    expect(bad.status).toBeLessThan(500);
  });

  it('answers with a warning for a shortened link, and saves the draft all the same', async () => {
    const res = await create({ source: 'Sign up: https://bit.ly/abc' });
    expect(res.status).toBe(201);
    expect(((await res.json()) as Created).warnings.map((w) => w.code)).toEqual(['shortener']);
    const none = await create({ source: 'Sign up: https://example.com/abc' });
    expect(((await none.json()) as Created).warnings).toEqual([]);
  });
});

function upload(name: string, type: string, bytes: Uint8Array, extra: Record<string, string> = {}) {
  const form = new FormData();
  form.set('file', new File([Buffer.from(bytes)], name, { type }));
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return org.callForm('POST', '/api/attachments/upload', form);
}
const head = (...b: number[]) => new Uint8Array([...b, ...new Array(Math.max(0, 16 - b.length)).fill(0)]);
const ascii = (t: string, at = 0) => {
  const out = new Uint8Array(16);
  [...t].forEach((ch, i) => (out[at + i] = ch.charCodeAt(0)));
  return out;
};

describe('the upload route', () => {
  type Up = { name: string; mimeType: string; kind: string | null; size: number; url: string; error?: string };

  it('takes a PDF and answers with its name, type, size and kind', async () => {
    const res = await upload('Plan Q1.pdf', 'application/pdf', ascii('%PDF'));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      name: 'Plan Q1.pdf',
      mimeType: 'application/pdf',
      kind: 'document',
      size: 16,
    });
    expect(puts.at(-1)).toMatch(new RegExp(`^attachments/${org.orgId}/drafts/\\d+_Plan_Q1\\.pdf$`));
  });

  it('takes a calendar file whose browser sent no type, and an MP4 video', async () => {
    const ics = await upload('meeting.ics', '', ascii('BEGIN:VCALENDAR'));
    expect(ics.status).toBe(201);
    expect(((await ics.json()) as Up).mimeType).toBe('text/calendar');
    const mp4 = await upload('clip.mp4', 'video/mp4', ascii('ftyp', 4));
    expect(((await mp4.json()) as Up).kind).toBe('video');
  });

  it('answers voice for an OGG file sent as a voice note, and refuses an MP3 as one', async () => {
    const ok = await upload('note.ogg', 'audio/ogg', ascii('OggS'), { voice: 'true' });
    expect(((await ok.json()) as Up).kind).toBe('voice');
    const bad = await upload('song.mp3', 'audio/mpeg', ascii('ID3'), { voice: 'true' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as Up).error).toMatch(/OGG/);
  });

  it('takes a calendar file that starts with a byte order mark', async () => {
    const bom = new Uint8Array(32);
    [0xef, 0xbb, 0xbf, ...[...'BEGIN:VCALENDAR'].map((c) => c.charCodeAt(0))].forEach((b, i) => (bom[i] = b));
    expect((await upload('outlook.ics', 'text/calendar', bom)).status).toBe(201);
  });

  it('refuses a type it does not know and a file that is not what its type says', async () => {
    expect((await upload('run.exe', 'application/x-msdownload', head(0x4d, 0x5a))).status).toBe(400);
    const renamed = await upload('photo.png', 'image/png', ascii('%PDF'));
    expect(renamed.status).toBe(400);
    expect(((await renamed.json()) as Up).error).toMatch(/not what its name says/);
  });

  it('refuses a photo over the 16 MB limit with a plain reason', async () => {
    const big = new Uint8Array(16 * 1048576 + 1);
    big.set(head(0xff, 0xd8, 0xff));
    const res = await upload('big.jpg', 'image/jpeg', big);
    expect(res.status).toBe(400);
    expect(((await res.json()) as Up).error).toBe('File too large. The limit for this kind of file is 16 MB.');
  });
});

describe('the note about a chosen linked channel', () => {
  it('tells the composer which file a chosen channel cannot take, and nothing when all can', async () => {
    const db = getDb();
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'whatsapp', name: 'Linked', status: 'active', meta: { method: 'linked' } })
      .returning({ id: platformConnections.id });
    const channel = await upsertChannel(
      db,
      {
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: 'whatsapp',
        externalId: '120363000000000099@newsletter',
        name: 'Partner news',
      },
      { audienceIds: [await testAudienceId(org.orgId, 'Validators')] },
    );
    try {
      const choose = { audienceMode: 'channels', channelIds: [channel.id] };
      const withPdf = ((await (await create({ attachments: [{ url: urlOf('report.pdf') }] })).json()) as Created)
        .announcement.id;
      expect((await org.call('PATCH', `/api/announcements/${withPdf}`, choose)).status).toBe(200);
      const asked = async (id: string) =>
        (
          (await (await org.call('GET', `/api/announcements/${id}/recipients`)).json()) as {
            fileProblem: string | null;
          }
        ).fileProblem;
      expect(await asked(withPdf)).toBe(
        'Channel Partner news takes photos and videos only. Remove report.pdf or choose groups instead.',
      );
      const withVideo = ((await (await create({ attachments: [{ url: urlOf('clip.mp4') }] })).json()) as Created)
        .announcement.id;
      expect((await org.call('PATCH', `/api/announcements/${withVideo}`, choose)).status).toBe(200);
      expect(await asked(withVideo)).toBeNull();
    } finally {
      await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
      await db.delete(channels).where(eq(channels.orgId, org.orgId));
      await db.delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
    }
  });
});
