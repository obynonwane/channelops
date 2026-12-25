import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const orgFindFirst = vi.fn();
const announcementsFindMany = vi.fn();
const select = vi.fn();
const resolveSpaceScope = vi.fn();
const insert = vi.fn();
const create = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create };
  },
}));
vi.mock('../services/ai-credits.js', () => ({
  AiCreditsError: class extends Error {},
  withAiCredits: (_db: unknown, _payer: unknown, _tier: unknown, run: () => Promise<unknown>) => run(),
}));
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: { orgs: { findFirst: orgFindFirst }, announcements: { findMany: announcementsFindMany } },
    select,
    insert,
  }),
}));
vi.mock('../lib/space-access.js', () => ({
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' }),
  resolveSpaceScope: (...a: unknown[]) => resolveSpaceScope(...a),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { askRoute } = await import('../routes/ask.js');
const app = new Hono().route('/api/ask', askRoute);
const SPACE = '12121212-1212-4212-8212-121212121212';
const ask = (body: unknown) =>
  app.request('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

function counts(...totals: number[]) {
  for (const total of totals) select.mockReturnValueOnce(chain([{ total }]).builder);
}

beforeEach(() => {
  vi.resetAllMocks();
  resolveSpaceScope.mockResolvedValue(null);
  vi.stubEnv('ANTHROPIC_API_KEY', 'key');
  orgFindFirst.mockResolvedValue({ name: 'Acme', plan: 'pro' });
  announcementsFindMany.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/ask', () => {
  it('rejects an empty or very long question', async () => {
    expect((await ask({ question: '' })).status).toBe(400);
    expect((await ask({ question: 'x'.repeat(501) })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('answers from a snapshot of the workspace and records the question', async () => {
    announcementsFindMany.mockResolvedValueOnce([
      {
        id: 'a-1',
        title: 'Outage',
        emailSubject: null,
        status: 'sent',
        createdAt: new Date('2026-01-01'),
        sendAt: null,
      },
    ]);
    select.mockReturnValueOnce(
      chain([{ announcementId: 'a-1', total: 4, delivered: 3, failed: 1, pending: 0 }]).builder,
    );
    counts(7, 12, 2, 5, 1);
    create.mockResolvedValueOnce({ content: [{ type: 'text', text: 'You sent 1 announcement.' }] });
    const logged = chain(undefined);
    insert.mockReturnValueOnce(logged.builder);

    const res = await ask({ question: 'How many did we send?', spaceId: SPACE });
    expect(await res.json()).toEqual({ answer: 'You sent 1 announcement.', queryType: 'nl_workspace_query' });

    const prompt = create.mock.calls[0]?.[0].messages[0].content as string;
    const snapshot = JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1)) as {
      org: { name: string };
      announcements: { delivery: unknown }[];
      summary: Record<string, number>;
    };
    expect(snapshot.org.name).toBe('Acme');
    expect(snapshot.announcements[0]?.delivery).toEqual({ total: 4, delivered: 3, failed: 1, pending: 0 });
    expect(snapshot.summary).toEqual({
      totalPartners: 7,
      totalChannels: 12,
      openConversations: 2,
      resolvedConversations: 5,
      freqCapHitsThisWeek: 1,
    });
    expect(logged.calls.find(([m]) => m === 'values')?.[1][0]).toEqual({
      orgId: 'org-1',
      spaceId: SPACE,
      userId: 'user-1',
      question: 'How many did we send?',
      answer: 'You sent 1 announcement.',
    });
  });

  it('answers not found for a Space the person cannot see, and reads nothing', async () => {
    resolveSpaceScope.mockResolvedValue(undefined);
    const res = await ask({ question: 'How many did we send?', spaceId: SPACE });
    expect(res.status).toBe(404);
    expect(select).not.toHaveBeenCalled();
  });

  it('skips the delivery query when there are no recent announcements', async () => {
    counts(0, 0, 0, 0, 0);
    create.mockResolvedValueOnce({ content: [{ type: 'text', text: 'Nothing yet.' }] });
    insert.mockReturnValueOnce(chain(undefined).builder);
    expect((await ask({ question: 'Anything?' })).status).toBe(200);
    expect(select).toHaveBeenCalledTimes(5);
  });

  it('says the assistant is not configured, and records nothing, without an API key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    counts(0, 0, 0, 0, 0);
    expect((await ask({ question: 'Anything?' })).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('answers 502 and records nothing when the assistant fails', async () => {
    counts(0, 0, 0, 0, 0);
    create.mockRejectedValueOnce(new Error('overloaded'));
    const res = await ask({ question: 'Anything?' });
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('overloaded');
    expect(insert).not.toHaveBeenCalled();
  });
});
