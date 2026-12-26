import { describe, it, expect, vi, beforeEach } from 'vitest';

const { saveApp, merge, markFulfilled, send } = vi.hoisted(() => ({
  saveApp: vi.fn(),
  merge: vi.fn(),
  markFulfilled: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../repositories/admin/managed-bots.js', () => ({
  markManagedBotRequestFulfilled: markFulfilled,
  markManagedBotRequestRejected: vi.fn(),
  getNewestOrgUserContactForStaff: async () => ({ email: 'newest@acme.test', name: 'Newest' }),
  getOrgNameForStaff: async () => 'Acme',
}));
vi.mock('../repositories/users.js', () => ({
  getUserContact: async () => ({ id: 'u', email: 'a@acme.test', name: 'A', deactivatedAt: null }),
}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn(),
  deletePlatformConnection: vi.fn(),
  mergePlatformConnectionMeta: merge,
}));
vi.mock('../services/slack-own-app.js', () => ({ saveOwnSlackApp: saveApp }));
vi.mock('../repositories/admin/admin-accounts.js', () => ({ appendAdminAudit: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail: send }));

const { fulfilSlackRequest } = await import('../services/managed-bot-requests.js');

const request = {
  id: 'req-1',
  orgId: 'org-1',
  platform: 'slack',
  botDisplayName: 'Acme Slack',
  botUsername: '',
  requestedBy: 'u',
} as never;
const keys = { clientId: 'c', clientSecret: 's', signingSecret: 'x' } as never;

beforeEach(() => {
  vi.resetAllMocks();
  saveApp.mockResolvedValue({ connectionId: 'conn-9' });
  markFulfilled.mockResolvedValue(true);
  send.mockResolvedValue(undefined);
});

describe('a Slack app the team sets up', () => {
  it('is marked as set up by the team', async () => {
    await fulfilSlackRequest({} as never, request, keys, 'Done');
    expect(merge).toHaveBeenCalledWith({}, 'conn-9', 'org-1', { managedByChannelOps: true });
  });
});
