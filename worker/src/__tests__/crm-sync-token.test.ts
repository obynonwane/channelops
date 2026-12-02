import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { findFirst, update } = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn() }));

vi.mock('../db/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createDb: () => ({ query: { crmConnections: { findFirst } }, update }),
}));

import { processCrmSync } from '../processors/crm-sync.js';
import { encryptSecret } from '../db/index.js';

const fetchMock = vi.fn();
const job = { orgId: 'org-1', provider: 'pipedrive', connectionId: 'conn-1' } as const;
const sentAuthorization = () =>
  (fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> }).headers['Authorization'];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://unused');
  vi.stubEnv('BETTER_AUTH_SECRET', 'crm-sync-test-secret');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
  update.mockReturnValue({ set: () => ({ where: () => Promise.resolve() }) });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('CRM sync access token', () => {
  it('decrypts a token the API stored encrypted before calling the CRM', async () => {
    findFirst.mockResolvedValue({ status: 'connected', meta: { access_token: encryptSecret('crm-token') } });
    await processCrmSync(job);
    expect(sentAuthorization()).toBe('Bearer crm-token');
  });

  it('still accepts a token stored in plain text before tokens were encrypted', async () => {
    findFirst.mockResolvedValue({ status: 'connected', meta: { access_token: 'legacy-plain-token' } });
    await processCrmSync(job);
    expect(sentAuthorization()).toBe('Bearer legacy-plain-token');
  });
});
