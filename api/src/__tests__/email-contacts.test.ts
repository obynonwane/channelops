/**
 * Tests for POST /api/import/:spaceId/email-contacts
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockInsert, mockSelect } = vi.hoisted(() => ({
  mockInsert: vi.fn(),
  mockSelect: vi.fn(),
}));

vi.mock('drizzle-orm', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  eq: vi.fn(() => ({})),
  and: vi.fn((...args: unknown[]) => args),
  count: vi.fn(() => ({})),
  ne: vi.fn(() => ({})),
  isNull: vi.fn(() => ({})),
}));

vi.mock('../db/index.js', () => ({
  partners: {},
  channels: {},
  platformConnections: {},
  spaces: {},
}));

vi.mock('../lib/space-access.js', () => ({
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' }),
  canSeeSpace: async () => true,
  canOperateSpace: async () => true,
}));
vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({
    select: mockSelect,
    insert: mockInsert,
    query: { spaces: { findFirst: vi.fn(async () => ({ id: 'space-1', orgId: 'org-1' })) } },
  })),
}));

vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAudiences: async (_db: unknown, _org: unknown, _user: unknown, names: string[]) =>
    names.map((name) => ({ id: 'aud-1', name })),
}));
vi.mock('../repositories/channels.js', () => ({
  insertChannelIfNew: async (
    db: {
      insert: (t: unknown) => {
        values: (v: unknown) => { onConflictDoNothing: () => { returning: (c?: unknown) => Promise<unknown[]> } };
      };
    },
    data: Record<string, unknown>,
  ) => {
    const rows = await db
      .insert('channels')
      .values({ ...data, env: 'live' })
      .onConflictDoNothing()
      .returning({});
    return rows.length > 0;
  },
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

import { importRoute } from '../routes/import.js';

const app = new Hono().route('/api/import', importRoute);

const mockEmailConn = { id: 'pc-email-1', platform: 'email', orgId: 'org-1' };

/** Makes onConflictDoNothing() return a thenable that also has .returning() */
function makeOCD(rows: unknown[]) {
  return Object.assign(Promise.resolve(rows), {
    returning: vi.fn(() => Promise.resolve(rows)),
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  // Default: email connection found
  mockSelect.mockReturnValue({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(() => Promise.resolve([mockEmailConn])),
      })),
    })),
  });

  // Default: partner + channel inserts succeed
  let insertCall = 0;
  mockInsert.mockImplementation(() => {
    insertCall++;
    const rows = insertCall % 2 === 1 ? [{ id: 'p-1' }] : [];
    return { values: vi.fn(() => ({ onConflictDoNothing: vi.fn(() => makeOCD(rows)) })) };
  });
});

describe('POST /api/import/:spaceId/email-contacts', () => {
  it('imports valid contacts and returns imported count', async () => {
    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audiences: ['Partners'],
        consentConfirmed: true,
        contacts: [
          { email: 'alice@acme.com', name: 'Alice', partnerName: 'Acme Corp' },
          { email: 'bob@beta.io', name: 'Bob' },
        ],
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { imported: number; skipped: number; errors: string[] };
    expect(body.imported).toBe(2);
    expect(body.skipped).toBe(0);
    expect(body.errors).toHaveLength(0);
  });

  it('returns 400 when no email connection exists', async () => {
    mockSelect.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => Promise.resolve([])),
        })),
      })),
    });

    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audiences: ['Partners'],
        consentConfirmed: true,
        contacts: [{ email: 'test@example.com' }],
      }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/email connection/i);
  });

  it('returns 400 for invalid email in contacts', async () => {
    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audiences: ['Partners'], consentConfirmed: true, contacts: [{ email: 'not-an-email' }] }),
    });

    expect(res.status).toBe(400);
  });

  it('returns 400 for empty contacts array', async () => {
    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audiences: ['Partners'], consentConfirmed: true, contacts: [] }),
    });

    expect(res.status).toBe(400);
  });

  it('returns 400 when contacts field is missing', async () => {
    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(400);
  });

  it('skips a contact and records an error when the DB insert throws', async () => {
    let insertCall = 0;
    mockInsert.mockImplementation(() => {
      insertCall++;
      if (insertCall === 1) {
        // first contact: partner insert throws
        return {
          values: vi.fn(() => ({
            onConflictDoNothing: vi.fn(() => {
              throw new Error('DB connection lost');
            }),
          })),
        };
      }
      // second contact: succeeds
      const rows = insertCall % 2 === 1 ? [{ id: 'p-2' }] : [];
      return { values: vi.fn(() => ({ onConflictDoNothing: vi.fn(() => makeOCD(rows)) })) };
    });

    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audiences: ['Partners'],
        consentConfirmed: true,
        contacts: [{ email: 'fail@acme.com' }, { email: 'ok@acme.com' }],
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { imported: number; skipped: number; errors: string[] };
    expect(body.imported).toBe(1);
    expect(body.skipped).toBe(1);
    expect(body.errors[0]).toContain('fail@acme.com');
  });

  it('normalises email to lowercase', async () => {
    const insertedValues: unknown[] = [];
    mockInsert.mockImplementation(() => ({
      values: vi.fn((v: unknown) => {
        insertedValues.push(v);
        return { onConflictDoNothing: vi.fn(() => makeOCD([])) };
      }),
    }));

    await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audiences: ['Partners'],
        consentConfirmed: true,
        contacts: [{ email: 'Alice@ACME.COM' }],
      }),
    });

    // The channel insert (even call) uses externalId = lowercased email
    const channelInsert = insertedValues[1] as { externalId?: string };
    expect(channelInsert?.externalId).toBe('alice@acme.com');
  });

  it('defaults name to the email prefix when name is not provided', async () => {
    const insertedValues: unknown[] = [];
    mockInsert.mockImplementation(() => ({
      values: vi.fn((v: unknown) => {
        insertedValues.push(v);
        return { onConflictDoNothing: vi.fn(() => makeOCD([{ id: 'p-1' }])) };
      }),
    }));

    await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audiences: ['Partners'],
        consentConfirmed: true,
        contacts: [{ email: 'jane@example.com' }],
      }),
    });

    // channel insert has name = 'jane'
    const channelInsert = insertedValues[1] as { name?: string };
    expect(channelInsert?.name).toBe('jane');
  });

  it('rejects a request with more than 500 contacts', async () => {
    const contacts = Array.from({ length: 501 }, (_, i) => ({ email: `user${i}@example.com` }));
    const res = await app.request('/api/import/sp-1/email-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audiences: ['Partners'], consentConfirmed: true, contacts }),
    });

    expect(res.status).toBe(400);
  });
});
