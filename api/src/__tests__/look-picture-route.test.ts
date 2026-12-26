import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';

const { putObject } = vi.hoisted(() => ({ putObject: vi.fn() }));
vi.mock('../lib/object-storage.js', () => ({
  publicStorageConfigured: () => true,
  putObject,
  deleteObject: vi.fn(),
  getObjectBytes: vi.fn(),
  publicUrlFor: (key: string) => `https://files.example.test/${key}`,
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const NOBODY = '00000000-0000-4000-8000-000000000000';
let org: TestOrg;
let connectionId = '';

const form = (type = 'image/png', bytes: Uint8Array = PNG) => {
  const f = new FormData();
  f.append('file', new File([bytes], 'pic', { type }));
  return f;
};

beforeAll(async () => {
  org = await signUpTestOrg('look-picture');
  const [row] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'telegram', name: 'Bot', status: 'active', meta: { token: 'x' } })
    .returning({ id: platformConnections.id });
  connectionId = row?.id ?? '';
}, 60_000);

afterAll(async () => {
  await getDb().delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

beforeEach(() => {
  putObject.mockReset();
  putObject.mockResolvedValue(undefined);
});

describe('POST /api/connections/:connectionId/branding/picture', () => {
  it('stores the picture and gives back its address, without changing the saved look', async () => {
    const res = await org.callForm('POST', `/api/connections/${connectionId}/branding/picture`, form());
    expect(res.status).toBe(201);
    const { logoUrl } = (await res.json()) as { logoUrl: string };
    expect(logoUrl).toMatch(new RegExp(`/logos/${org.orgId}/look-`));
    const look = await org.call('GET', '/api/connections?platform=telegram');
    const { connections } = (await look.json()) as { connections: { id: string; look: { logoUrl: string | null } }[] };
    expect(connections.find((c) => c.id === connectionId)?.look.logoUrl).toBeNull();
  });

  it('refuses a GIF in plain words', async () => {
    const res = await org.callForm('POST', `/api/connections/${connectionId}/branding/picture`, form('image/gif'));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Use a PNG or JPG picture.');
  });

  it('refuses a request with no file', async () => {
    const res = await org.callForm('POST', `/api/connections/${connectionId}/branding/picture`, new FormData());
    expect(res.status).toBe(400);
  });

  it("answers 404 for a bot or app that is not this organisation's", async () => {
    const res = await org.callForm('POST', `/api/connections/${NOBODY}/branding/picture`, form());
    expect(res.status).toBe(404);
    expect(putObject).not.toHaveBeenCalled();
  });
});

describe('POST /api/connections/:connectionId/branding/spaces/:id/picture', () => {
  it('stores a picture for a Space look', async () => {
    const res = await org.callForm(
      'POST',
      `/api/connections/${connectionId}/branding/spaces/${org.spaceId}/picture`,
      form('image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 1])),
    );
    expect(res.status).toBe(201);
    expect(((await res.json()) as { logoUrl: string }).logoUrl).toMatch(/\.jpg$/);
  });

  it("answers 404 for a Space that is not this organisation's", async () => {
    const res = await org.callForm(
      'POST',
      `/api/connections/${connectionId}/branding/spaces/${NOBODY}/picture`,
      form(),
    );
    expect(res.status).toBe(404);
    expect(putObject).not.toHaveBeenCalled();
  });
});
