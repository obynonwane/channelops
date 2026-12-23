/** Previews from the customer's own text, and the AI's version only on request. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, platformConnections, variants } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { AiCreditsError } from '../services/ai-credits.js';
import {
  addTestMember,
  signUpTestOrg,
  removeTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
const ai = vi.hoisted(() => ({ formatForPlatforms: vi.fn() }));
vi.mock('../services/formatter.js', () => ai);

let org: TestOrg;
let viewer: TestMember;
let drafter: TestMember;

async function draft(source = 'Please **confirm** the [guide](https://x.io/g)'): Promise<string> {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Hello', source });
  return ((await res.json()) as { announcement: { id: string } }).announcement.id;
}

const previews = async (id: string) =>
  (await getDb().select().from(variants).where(eq(variants.announcementId, id))).map((v) => ({
    platform: v.platform,
    text: (v.payload as { text: string }).text,
  }));

beforeAll(async () => {
  org = await signUpTestOrg('improve');
  viewer = await addTestMember(org, 'improve-viewer', 'space_viewer');
  drafter = await addTestMember(org, 'improve-drafter', 'space_drafter');
  const [slack] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [tg] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'telegram', name: 'Bot', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const audience = await testAudienceId(org.orgId, 'Everyone');
  for (const [conn, platform, externalId] of [
    [slack!.id, 'slack', 'C1'],
    [tg!.id, 'telegram', '-100'],
  ] as const) {
    await upsertChannel(
      getDb(),
      { orgId: org.orgId, platformConnectionId: conn, platform, externalId, name: externalId },
      { audienceIds: [audience] },
    );
  }
}, 60_000);

afterAll(async () => {
  await viewer.remove();
  await drafter.remove();
  await removeTestOrg(org);
});

beforeEach(() => {
  ai.formatForPlatforms.mockReset();
  vi.unstubAllEnvs();
});

describe('POST /api/announcements/:id/format', () => {
  it('builds each Preview from the customer text with no AI call and no AI key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const id = await draft();
    const res = await org.call('POST', `/api/announcements/${id}/format`);
    expect(res.status).toBe(200);
    expect(ai.formatForPlatforms).not.toHaveBeenCalled();
    const rows = await previews(id);
    expect(rows.find((r) => r.platform === 'slack')?.text).toBe('Please *confirm* the <https://x.io/g|guide>');
    expect(rows.find((r) => r.platform === 'telegram')?.text).toBe(
      'Please <b>confirm</b> the <a href="https://x.io/g">guide</a>',
    );
  });

  it('rebuilds the Previews from the source each time, replacing an improved version', async () => {
    const id = await draft('One');
    await org.call('POST', `/api/announcements/${id}/format`);
    await org.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'Improved' });
    await org.call('PATCH', `/api/announcements/${id}`, { source: 'Two' });
    await org.call('POST', `/api/announcements/${id}/format`);
    expect((await previews(id)).find((r) => r.platform === 'slack')?.text).toBe('Two');
  });
});

describe('POST /api/announcements/:id/improve', () => {
  it('answers plainly when no AI key is set and saves nothing', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    const res = await org.call('POST', `/api/announcements/${id}/improve`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('AI is not set up');
    expect(ai.formatForPlatforms).not.toHaveBeenCalled();
  });

  it('returns the AI version per platform without saving it', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    ai.formatForPlatforms.mockImplementation(async (_s: string, _t: string, platforms: string[]) =>
      platforms.map((platform) => ({
        platform,
        text: `AI ${platform}`,
        payload: { title: 'Hello', text: `AI ${platform}` },
      })),
    );
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    const before = await previews(id);
    const res = await org.call('POST', `/api/announcements/${id}/improve`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { platforms: { platform: string; text: string }[] };
    expect(body.platforms.map((p) => p.text).sort()).toEqual(['AI slack', 'AI telegram']);
    expect(await previews(id)).toEqual(before);
    expect(ai.formatForPlatforms.mock.calls[0]![3]).toMatchObject({ orgId: org.orgId });
  });

  it('answers 402 with the credits message when the batch cannot be paid for', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    ai.formatForPlatforms.mockRejectedValue(new AiCreditsError('Not enough AI credits.'));
    const id = await draft();
    const res = await org.call('POST', `/api/announcements/${id}/improve`);
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toBe('Not enough AI credits.');
  });

  it('says so when the AI returned nothing usable', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    ai.formatForPlatforms.mockImplementation(async (_s: string, _t: string, platforms: string[]) =>
      platforms.map((platform) => ({ platform, text: 'x', payload: {}, fellBack: true })),
    );
    const id = await draft();
    const res = await org.call('POST', `/api/announcements/${id}/improve`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('could not improve');
  });
});

describe('POST /api/ai/announcements/:id/review', () => {
  it('says the message was not checked when no AI key is set, instead of an empty clean review', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const id = await draft();
    const res = await org.call('POST', `/api/ai/announcements/${id}/review`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: [], checked: false });
  });
});

describe('who may use it', () => {
  it('lets a drafter choose a version but not a viewer, who also cannot spend credits on improve', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    expect((await viewer.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'x' })).status).toBe(403);
    expect((await viewer.call('POST', `/api/announcements/${id}/improve`)).status).toBe(403);
    expect(ai.formatForPlatforms).not.toHaveBeenCalled();
    expect((await drafter.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'Mine' })).status).toBe(200);
  });

  it('tells a missing announcement from a missing AI key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const res = await org.call('POST', '/api/announcements/00000000-0000-0000-0000-000000000000/improve');
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/announcements/:id/variants/:platform', () => {
  it('uses the given text as that platform Preview and keeps the title', async () => {
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    const res = await org.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'Chosen' });
    expect(res.status).toBe(200);
    const [row] = await getDb().select().from(variants).where(eq(variants.announcementId, id));
    const slack = (await previews(id)).find((r) => r.platform === 'slack');
    expect(slack?.text).toBe('Chosen');
    expect((row!.payload as { title: string }).title).toBe('Hello');
    expect((await previews(id)).find((r) => r.platform === 'telegram')?.text).not.toBe('Chosen');
  });

  it('is 404 for an unknown platform or one with no Preview, and refuses empty text', async () => {
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    expect((await org.call('PUT', `/api/announcements/${id}/variants/nope`, { text: 'x' })).status).toBe(404);
    expect((await org.call('PUT', `/api/announcements/${id}/variants/email`, { text: 'x' })).status).toBe(404);
    expect((await org.call('PUT', `/api/announcements/${id}/variants/slack`, { text: '' })).status).toBe(400);
  });

  it('is refused when the announcement is not a draft, and 404 for another org', async () => {
    const id = await draft();
    await org.call('POST', `/api/announcements/${id}/format`);
    await getDb().update(announcements).set({ status: 'sent' }).where(eq(announcements.id, id));
    expect((await org.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'x' })).status).toBe(400);
    const other = await signUpTestOrg('improveother');
    try {
      expect((await other.call('PUT', `/api/announcements/${id}/variants/slack`, { text: 'x' })).status).toBe(404);
    } finally {
      await removeTestOrg(other);
    }
  });
});
