import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '../database.js';
import { emailDesigns } from '../db/index.js';
import { defaultDesign } from '../services/email-design/schema.js';
import { MAX_IMAGE_BYTES } from '../services/email-design/images.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const putObject = vi.fn(async () => undefined);
vi.mock('../lib/object-storage.js', async (original) => ({
  ...(await original<typeof import('../lib/object-storage.js')>()),
  putObject: (...args: unknown[]) => putObject(...(args as [])),
}));
const scan = vi.fn(async () => 'clean' as const);
const scanner = vi.fn(() => false);
vi.mock('../lib/virus-scan.js', () => ({ scanBuffer: () => scan(), scannerConfigured: () => scanner() }));

const db = getDb();
const content = defaultDesign();
let org: TestOrg;
let other: TestOrg;
let drafter: TestMember;
let drafter2: TestMember;
let viewer: TestMember;
let n = 0;
const nameOf = () => `Style ${Date.now()}-${n++}`;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function make(who: { call: TestOrg['call'] }, name = nameOf(), spaceId = org.spaceId): Promise<{ id: string }> {
  const res = await who.call('POST', '/api/email-designs', { spaceId, name, content });
  expect(res.status).toBe(201);
  return ((await res.json()) as { design: { id: string } }).design;
}

async function upload(who: TestOrg, bytes: Buffer, name = 'logo.png') {
  const form = new FormData();
  form.append('file', new File([new Uint8Array(bytes)], name));
  return who.callForm('POST', `/api/email-designs/images?spaceId=${org.spaceId}`, form);
}

beforeAll(async () => {
  org = await signUpTestOrg('designs');
  other = await signUpTestOrg('designs-other');
  drafter = await addTestMember(org, 'designs-drafter', 'space_drafter');
  drafter2 = await addTestMember(org, 'designs-drafter2', 'space_drafter');
  viewer = await addTestMember(org, 'designs-viewer', 'space_viewer');
}, 120_000);

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.delete(emailDesigns).where(eq(emailDesigns.orgId, org.orgId));
  await db.delete(emailDesigns).where(eq(emailDesigns.orgId, other.orgId));
  for (const m of [drafter, drafter2, viewer]) await m.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('who may change a design', () => {
  it('lets the maker change and delete their own design, and nobody else except a Space Admin', async () => {
    const mine = await make(drafter);
    expect((await drafter2.call('PATCH', `/api/email-designs/${mine.id}`, { name: nameOf() })).status).toBe(403);
    expect((await drafter2.call('DELETE', `/api/email-designs/${mine.id}`)).status).toBe(403);
    expect((await drafter.call('PATCH', `/api/email-designs/${mine.id}`, { name: nameOf() })).status).toBe(200);
    expect((await org.call('PATCH', `/api/email-designs/${mine.id}`, { name: nameOf() })).status).toBe(200);
    expect((await drafter.call('DELETE', `/api/email-designs/${mine.id}`)).status).toBe(200);
    expect((await drafter.call('GET', `/api/email-designs/${mine.id}`)).status).toBe(404);
  });

  it('lets everyone in the Space see a design, a Viewer included, but not make or change one', async () => {
    const shared = await make(org);
    expect((await viewer.call('GET', `/api/email-designs/${shared.id}`)).status).toBe(200);
    const list = (await (await viewer.call('GET', `/api/email-designs?spaceId=${org.spaceId}`)).json()) as {
      designs: { id: string }[];
    };
    expect(list.designs.map((d) => d.id)).toContain(shared.id);
    expect((await viewer.call('POST', '/api/email-designs', { name: nameOf(), content })).status).toBe(403);
    expect((await viewer.call('POST', `/api/email-designs/${shared.id}/copy`)).status).toBe(403);
  });
});

describe('another organisation', () => {
  it('cannot see, use, copy, change or list a design it does not own, and gets 404 every time', async () => {
    const mine = await make(org);
    for (const [method, path, body] of [
      ['GET', `/api/email-designs/${mine.id}`],
      ['POST', `/api/email-designs/${mine.id}/copy`],
      ['PATCH', `/api/email-designs/${mine.id}`, { name: 'Taken over' }],
      ['DELETE', `/api/email-designs/${mine.id}`],
    ] as const) {
      expect((await other.call(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await other.call('GET', `/api/email-designs?spaceId=${org.spaceId}`)).status).toBe(404);
    const own = (await (await other.call('GET', '/api/email-designs')).json()) as { designs: unknown[] };
    expect(own.designs).toEqual([]);
    expect(
      (await other.call('POST', '/api/email-designs', { spaceId: org.spaceId, name: nameOf(), content })).status,
    ).toBe(404);
    expect((await other.call('GET', '/api/email-designs/not-an-id')).status).toBe(404);
  });
});

describe('names', () => {
  it('refuses a name already used in the Space, whatever the capital letters, and numbers the copies', async () => {
    const name = nameOf();
    const first = await make(org, name);
    const again = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: name.toUpperCase(),
      content,
    });
    expect(again.status).toBe(409);
    const second = await make(org);
    expect((await org.call('PATCH', `/api/email-designs/${second.id}`, { name })).status).toBe(409);
    const copy1 = (await (await org.call('POST', `/api/email-designs/${first.id}/copy`)).json()) as {
      design: { name: string };
    };
    const copy2 = (await (await org.call('POST', `/api/email-designs/${first.id}/copy`)).json()) as {
      design: { name: string };
    };
    expect(copy1.design.name).toBe(`Copy of ${name}`);
    expect(copy2.design.name).toBe(`Copy of ${name} (2)`);
  });
});

describe('pictures in a design', () => {
  it('accepts only pictures uploaded to this organisation', async () => {
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_URL', 'https://files.example.com');
    const foreign = { ...content, logoUrl: 'https://elsewhere.example.com/logo.png' };
    const otherOrgs = { ...content, logoUrl: `https://files.example.com/attachments/${other.orgId}/designs/a.png` };
    const own = { ...content, logoUrl: `https://files.example.com/attachments/${org.orgId}/designs/a.png` };
    for (const bad of [foreign, otherOrgs]) {
      expect(
        (await org.call('POST', '/api/email-designs', { spaceId: org.spaceId, name: nameOf(), content: bad })).status,
      ).toBe(400);
      expect((await org.call('POST', '/api/email-designs/preview', { spaceId: org.spaceId, design: bad })).status).toBe(
        400,
      );
    }
    const created = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: nameOf(),
      content: own,
    });
    expect(created.status).toBe(201);
    const id = ((await created.json()) as { design: { id: string } }).design.id;
    expect((await org.call('PATCH', `/api/email-designs/${id}`, { content: foreign })).status).toBe(400);
  });

  describe('upload', () => {
    it('says storage is not set up when it is not', async () => {
      for (const key of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'])
        vi.stubEnv(key, '');
      expect((await upload(org, png)).status).toBe(503);
    });

    it('stores a real picture in the organisation’s own folder and refuses anything else', async () => {
      vi.stubEnv('R2_ACCOUNT_ID', 'acct');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
      vi.stubEnv('R2_BUCKET_NAME', 'bucket');
      vi.stubEnv('R2_PUBLIC_URL', 'https://files.example.com');
      const ok = await upload(org, png);
      expect(ok.status).toBe(201);
      const { url } = (await ok.json()) as { url: string };
      expect(url).toMatch(
        new RegExp(`^https://files\\.example\\.com/attachments/${org.orgId}/designs/[0-9a-f-]+\\.png$`),
      );
      const lastKey = (putObject.mock.calls.at(-1) as unknown as [string, Buffer, string])[0];
      expect(lastKey).toContain(`attachments/${org.orgId}/designs/`);
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      expect((await upload(org, svg, 'logo.png')).status).toBe(400);
      expect((await upload(org, Buffer.concat([png, Buffer.alloc(MAX_IMAGE_BYTES)]))).status).toBe(400);
      const none = await org.callForm('POST', `/api/email-designs/images?spaceId=${org.spaceId}`, new FormData());
      expect(none.status).toBe(400);
      const tooBig = new FormData();
      tooBig.append('file', new File([new Uint8Array(MAX_IMAGE_BYTES + 200_000)], 'big.png'));
      const calls = putObject.mock.calls.length;
      expect((await org.callForm('POST', `/api/email-designs/images?spaceId=${org.spaceId}`, tooBig)).status).toBe(400);
      expect(putObject.mock.calls.length).toBe(calls);
      scanner.mockReturnValue(true);
      scan.mockResolvedValueOnce('infected' as never);
      expect((await upload(org, png)).status).toBe(400);
      scanner.mockReturnValue(false);
    });
  });
});

describe('copying a design with a long name', () => {
  it('keeps the number in the name so every copy gets its own', async () => {
    const long = 'L'.repeat(78);
    const first = await make(org, long);
    const names: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await org.call('POST', `/api/email-designs/${first.id}/copy`);
      expect(res.status).toBe(201);
      names.push(((await res.json()) as { design: { name: string } }).design.name);
    }
    expect(new Set(names).size).toBe(3);
    expect(names.every((n) => n.length <= 80)).toBe(true);
  });
});

describe('blocks', () => {
  const table = {
    type: 'table',
    aligns: ['left', 'right'],
    rows: [
      ['Name', 'Score'],
      ['Ada', '9'],
    ],
  };

  it('shows a table in the preview and refuses a broken block in words', async () => {
    const ok = await org.call('POST', '/api/email-designs/preview', {
      spaceId: org.spaceId,
      design: { ...content, blocks: [table] },
      subject: 'Hello',
      bodyText: 'Body',
    });
    expect(ok.status).toBe(200);
    const out = (await ok.json()) as { html: string; text: string };
    expect(out.html).toContain('Ada');
    expect(out.text).toContain('Ada');
    const broken = await org.call('POST', '/api/email-designs/preview', {
      spaceId: org.spaceId,
      design: { ...content, blocks: [{ ...table, rows: [['a', 'b'], ['c']] }] },
    });
    expect(broken.status).toBe(400);
  });

  it('accepts only own-organisation pictures inside blocks, also inside columns', async () => {
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_URL', 'https://files.example.com');
    const image = (url: string) => ({ type: 'image', url, alt: 'x' });
    const foreign = image('https://elsewhere.example.com/a.png');
    const own = image(`https://files.example.com/attachments/${org.orgId}/designs/a.png`);
    for (const bad of [[foreign], [{ type: 'columns', columns: [[foreign], [{ type: 'text', text: 'x' }]] }]]) {
      const res = await org.call('POST', '/api/email-designs', {
        spaceId: org.spaceId,
        name: nameOf(),
        content: { ...content, blocks: bad },
      });
      expect(res.status).toBe(400);
    }
    const good = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: nameOf(),
      content: { ...content, blocks: [own, table] },
    });
    expect(good.status).toBe(201);
    const id = ((await good.json()) as { design: { id: string } }).design.id;
    const columns = { type: 'columns', columns: [[foreign], [{ type: 'text', text: 'x' }]] };
    expect(
      (await org.call('PATCH', `/api/email-designs/${id}`, { content: { ...content, blocks: [columns] } })).status,
    ).toBe(400);
  });

  it('refuses a request that is far too large before reading it', async () => {
    const huge = { ...content, blocks: [{ type: 'text', text: 'x'.repeat(2 * 1024 * 1024) }] };
    const res = await org.call('POST', '/api/email-designs/preview', { spaceId: org.spaceId, design: huge });
    expect(res.status).toBe(413);
  });
});

describe('preview', () => {
  const body = (over: Record<string, unknown> = {}) => ({
    spaceId: org.spaceId,
    design: content,
    subject: 'Hello',
    bodyText: 'Body',
    ...over,
  });

  it('returns the email, its plain-text copy and its size', async () => {
    const res = await org.call('POST', '/api/email-designs/preview', body({ signature: 'Best', ack: true }));
    expect(res.status).toBe(200);
    const out = (await res.json()) as { html: string; text: string; bytes: number; warnings: string[] };
    expect(out.html).toContain('Hello');
    expect(out.text).toContain('Best');
    expect(out.bytes).toBeGreaterThan(1000);
    expect(out.warnings).toEqual([]);
  });

  it('refuses a bad colour and a Space the caller cannot see, and says when the email is large', async () => {
    const long = await org.call('POST', '/api/email-designs/preview', body({ bodyText: 'x'.repeat(50_000) }));
    expect(((await long.json()) as { tooLarge: boolean }).tooLarge).toBe(false);
    expect(
      (
        await org.call(
          'POST',
          '/api/email-designs/preview',
          body({ design: { ...content, colors: { ...content.colors, accent: 'red' } } }),
        )
      ).status,
    ).toBe(400);
    expect((await other.call('POST', '/api/email-designs/preview', body())).status).toBe(404);
    expect((await org.call('POST', '/api/email-designs/preview', { design: content })).status).toBe(404);
  });
});

describe('the list', () => {
  it('is read a page at a time', async () => {
    for (let i = 0; i < 3; i += 1) await make(org, `Page ${i} ${Date.now()}`);
    const first = (await (await org.call('GET', `/api/email-designs?spaceId=${org.spaceId}&limit=2`)).json()) as {
      designs: unknown[];
      nextCursor: string | null;
    };
    expect(first.designs).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const next = (await (
      await org.call(
        'GET',
        `/api/email-designs?spaceId=${org.spaceId}&limit=2&cursor=${encodeURIComponent(first.nextCursor!)}`,
      )
    ).json()) as { designs: unknown[] };
    expect(next.designs.length).toBeGreaterThan(0);
    expect((await org.call('GET', `/api/email-designs?spaceId=${org.spaceId}&cursor=nonsense`)).status).toBe(400);
  });
});
