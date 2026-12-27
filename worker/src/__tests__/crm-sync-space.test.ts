import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { crmFind, spaceFind, update, insert, values } = vi.hoisted(() => ({
  crmFind: vi.fn(),
  spaceFind: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
}));

vi.mock('../db/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createDb: () => ({
    query: { crmConnections: { findFirst: crmFind }, spaces: { findFirst: spaceFind } },
    update,
    insert,
  }),
}));

import { processCrmSync } from '../processors/crm-sync.js';

const fetchMock = vi.fn();
const job = { orgId: 'org-1', provider: 'pipedrive', connectionId: 'conn-1' } as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://unused');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: [{ id: 7, name: 'Ada', email: [{ value: 'ada@x.example' }] }] }),
  });
  crmFind.mockResolvedValue({ status: 'connected', meta: { access_token: 'plain-token' } });
  update.mockReturnValue({ set: () => ({ where: () => Promise.resolve() }) });
  values.mockReturnValue({ onConflictDoNothing: () => Promise.resolve() });
  insert.mockReturnValue({ values });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('CRM sync places partners in a Space', () => {
  it('puts each synced partner in the organisation’s oldest active Space', async () => {
    spaceFind.mockResolvedValue({ id: 'space-oldest' });
    await processCrmSync(job);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org-1', spaceId: 'space-oldest', name: 'Ada' }),
    );
  });

  it('adds nothing when the organisation has no active Space', async () => {
    spaceFind.mockResolvedValue(undefined);
    await processCrmSync(job);
    expect(insert).not.toHaveBeenCalled();
  });
});
