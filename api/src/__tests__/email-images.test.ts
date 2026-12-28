import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '../database.js';
import { emailDesigns, emailImages, emailSignatures } from '../db/index.js';
import { defaultDesign } from '../services/email-design/schema.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../lib/object-storage.js', async (original) => ({
  ...(await original<typeof import('../lib/object-storage.js')>()),
  putObject: vi.fn(async () => undefined),
  storageConfigured: () => true,
  publicUrlFor: (key: string) => `https://files.example.com/${key}`,
}));
vi.mock('../lib/virus-scan.js', () => ({ scanBuffer: async () => 'clean', scannerConfigured: () => false }));

const db = getDb();
let org: TestOrg;
let other: TestOrg;
let drafter: TestMember;
let drafter2: TestMember;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

type Image = { id: string; url: string; name: string };

async function upload(who: TestOrg, name = 'logo.png') {
  const form = new FormData();
  form.append('file', new File([new Uint8Array(png)], name));
  const res = await who.callForm('POST', `/api/email-designs/images?spaceId=${org.spaceId}`, form);
  expect(res.status).toBe(201);
  return ((await res.json()) as { url: string; image: Image }).image;
}

async function seed(userId: string, name: string): Promise<Image> {
  const [row] = await db
    .insert(emailImages)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      createdBy: userId,
      name,
      url: `https://files.example.com/attachments/${org.orgId}/designs/${name}`,
    })
    .returning();
  return row!;
}

beforeAll(async () => {
  vi.stubEnv('R2_ACCOUNT_ID', 'acct');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('R2_BUCKET_NAME', 'bucket');
  vi.stubEnv('R2_PUBLIC_URL', 'https://files.example.com');
  org = await signUpTestOrg('images');
  other = await signUpTestOrg('images-other');
  drafter = await addTestMember(org, 'images-drafter', 'space_drafter');
  drafter2 = await addTestMember(org, 'images-drafter2', 'space_drafter');
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  for (const o of [org, other]) {
    await db.delete(emailDesigns).where(eq(emailDesigns.orgId, o.orgId));
    await db.delete(emailImages).where(eq(emailImages.orgId, o.orgId));
    await db.delete(emailSignatures).where(eq(emailSignatures.orgId, o.orgId));
  }
  for (const m of [drafter, drafter2]) await m.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('the picture library', () => {
  it('keeps every upload, newest first, a page at a time', async () => {
    const a = await upload(org, 'a.png');
    const b = await upload(org, 'b.png');
    const c = await upload(org, 'c.png');
    const first = (await (await org.call('GET', `/api/email-images?spaceId=${org.spaceId}&limit=2`)).json()) as {
      images: Image[];
      nextCursor: string | null;
    };
    expect(first.images.map((i) => i.id)).toEqual([c.id, b.id]);
    expect(first.nextCursor).not.toBeNull();
    const second = (await (
      await org.call('GET', `/api/email-images?spaceId=${org.spaceId}&limit=2&cursor=${first.nextCursor}`)
    ).json()) as { images: Image[] };
    expect(second.images[0]?.id).toBe(a.id);
    expect((await org.call('GET', `/api/email-images?cursor=nonsense`)).status).toBe(400);
  });

  it('lets the maker or a Space Admin remove a picture, and nobody else', async () => {
    const mine = await seed(drafter.userId, 'mine.png');
    expect((await drafter2.call('DELETE', `/api/email-images/${mine.id}`)).status).toBe(403);
    expect((await drafter.call('DELETE', `/api/email-images/${mine.id}`)).status).toBe(200);
    const again = await seed(drafter.userId, 'again.png');
    expect((await org.call('DELETE', `/api/email-images/${again.id}`)).status).toBe(200);
    expect((await org.call('DELETE', `/api/email-images/${again.id}`)).status).toBe(404);
  });

  it('refuses to remove a picture a saved design still shows', async () => {
    const image = await upload(org, 'banner.png');
    const content = defaultDesign();
    content.header = { ...content.header, imageUrl: image.url };
    const saved = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: `Uses ${Date.now()}`,
      content,
    });
    expect(saved.status).toBe(201);
    const { design } = (await saved.json()) as { design: { id: string } };
    const refused = await org.call('DELETE', `/api/email-images/${image.id}`);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toContain('not gone out yet');
    await org.call('DELETE', `/api/email-designs/${design.id}`);
    expect((await org.call('DELETE', `/api/email-images/${image.id}`)).status).toBe(200);
  });

  it('refuses to remove a picture an email that has not gone out yet keeps', async () => {
    const image = await upload(org, 'kept.png');
    const content = defaultDesign();
    content.header = { ...content.header, imageUrl: image.url };
    const saved = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: `Kept ${Date.now()}`,
      content,
    });
    const { design } = (await saved.json()) as { design: { id: string } };
    const made = await org.call('POST', '/api/announcements', {
      spaceId: org.spaceId,
      title: 'Uses a picture',
      source: 'Hello',
      emailDesignId: design.id,
    });
    expect(made.status).toBe(201);
    await org.call('DELETE', `/api/email-designs/${design.id}`);
    expect((await org.call('DELETE', `/api/email-images/${image.id}`)).status).toBe(409);
    const { announcement } = (await made.json()) as { announcement: { id: string } };
    await org.call('DELETE', `/api/announcements/${announcement.id}`);
    expect((await org.call('DELETE', `/api/email-images/${image.id}`)).status).toBe(200);
  });

  it('is invisible to another organisation', async () => {
    const image = await upload(org, 'private.png');
    expect((await other.call('DELETE', `/api/email-images/${image.id}`)).status).toBe(404);
    expect((await other.call('GET', `/api/email-images?spaceId=${org.spaceId}`)).status).toBe(404);
    const own = (await (await other.call('GET', '/api/email-images')).json()) as { images: Image[] };
    expect(own.images).toEqual([]);
  });
});

describe('the saved sign-off', () => {
  it('belongs to the person who saved it', async () => {
    expect(
      ((await (await drafter.call('GET', '/api/email-signature')).json()) as { signature: null }).signature,
    ).toBeNull();
    const saved = await drafter.call('PUT', '/api/email-signature', { signature: 'Best,\nAda' });
    expect(saved.status).toBe(200);
    const mine = (await (await drafter.call('GET', '/api/email-signature')).json()) as { signature: string };
    expect(mine.signature).toBe('Best,\nAda');
    const theirs = (await (await drafter2.call('GET', '/api/email-signature')).json()) as { signature: unknown };
    expect(theirs.signature).toBeNull();
    expect((await drafter.call('PUT', '/api/email-signature', { signature: '  \n ' })).status).toBe(400);
    await drafter.call('PUT', '/api/email-signature', { signature: 'Cheers, Ada' });
    expect(
      ((await (await drafter.call('GET', '/api/email-signature')).json()) as { signature: string }).signature,
    ).toBe('Cheers, Ada');
    expect((await drafter.call('DELETE', '/api/email-signature')).status).toBe(200);
    expect(
      ((await (await drafter.call('GET', '/api/email-signature')).json()) as { signature: unknown }).signature,
    ).toBeNull();
  });

  it('refuses an empty sign-off, a very long one and placeholder text', async () => {
    for (const signature of ['', 'x'.repeat(1001), 'Hi %%CONFIRM_URL%%']) {
      expect((await drafter.call('PUT', '/api/email-signature', { signature })).status, signature.slice(0, 12)).toBe(
        400,
      );
    }
  });

  it('says on each picture whether the caller may remove it', async () => {
    const mine = await seed(drafter.userId, 'mine2.png');
    const theirs = await seed(drafter2.userId, 'theirs2.png');
    const seen = (await (await drafter.call('GET', `/api/email-images?spaceId=${org.spaceId}`)).json()) as {
      images: { id: string; canRemove: boolean }[];
    };
    expect(seen.images.find((i) => i.id === mine.id)?.canRemove).toBe(true);
    expect(seen.images.find((i) => i.id === theirs.id)?.canRemove).toBe(false);
    const admin = (await (await org.call('GET', `/api/email-images?spaceId=${org.spaceId}`)).json()) as {
      images: { id: string; canRemove: boolean }[];
    };
    expect(admin.images.find((i) => i.id === theirs.id)?.canRemove).toBe(true);
  });
});
