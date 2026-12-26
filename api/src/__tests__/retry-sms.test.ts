/**
 * Tests for POST /api/announcements/:id/retry-sms-failed
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { addMock, getAnnouncementMock, listFailed, resetDelivery, getConnection, getBalance } = vi.hoisted(() => ({
  addMock: vi.fn().mockResolvedValue({ id: 'job-1' }),
  getAnnouncementMock: vi.fn(),
  listFailed: vi.fn(),
  resetDelivery: vi.fn(),
  getConnection: vi.fn(),
  getBalance: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: vi.fn(() => ({})) }));

vi.mock('../queues.js', () => ({
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: addMock },
}));

vi.mock('../repositories/announcements.js', () => ({
  getAnnouncement: getAnnouncementMock,
  getVariants: vi.fn().mockResolvedValue([]),
  listAnnouncements: vi.fn().mockResolvedValue([]),
  updateAnnouncementStatus: vi.fn().mockResolvedValue({}),
  updateAnnouncement: vi.fn().mockResolvedValue({}),
}));

vi.mock('../repositories/delivery.js', () => ({
  getDeliveryStatus: vi.fn().mockResolvedValue([]),
  listFailedDeliveries: listFailed,
  resetFailedDelivery: resetDelivery,
  restoreFailedDelivery: vi.fn().mockResolvedValue(undefined),
  countDeliveriesSince: vi.fn().mockResolvedValue(0),
}));

vi.mock('../repositories/platform-connections.js', () => ({ getPlatformConnection: getConnection }));
vi.mock('../repositories/channels.js', () => ({ listOpenCircuitChannelIds: vi.fn().mockResolvedValue(new Set()) }));
vi.mock('../services/credits.js', () => ({
  getWallet: vi.fn(async () => ({ allowance: 0, topup: await getBalance() })),
}));
vi.mock('../services/send-credits.js', () => ({
  creditsEnforced: vi.fn().mockResolvedValue(true),
  quoteSend: vi.fn(async (_db: unknown, _send: unknown, channels: unknown[]) => new Map([['sms', channels.length]])),
  payerOf: (row: { createdBy: string; payerUserId: string | null }) => row.payerUserId ?? row.createdBy,
}));
vi.mock('../lib/space-access.js', () => ({
  canOperateSpace: vi.fn().mockResolvedValue(true),
  canSeeSpace: vi.fn().mockResolvedValue(true),
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: null }),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

// Minimal stubs for imports the route file touches
vi.mock('../services/announcement.js', () => ({
  createDraft: vi.fn(),
  formatAnnouncement: vi.fn(),
  testSendAnnouncement: vi.fn(),
  submitAnnouncement: vi.fn(),
  castApprovalVote: vi.fn(),
  rejectAnnouncement: vi.fn(),
  cancelAnnouncement: vi.fn(),
}));

import { announcementsRoute } from '../routes/announcements.js';

vi.mock('../services/can-send.js', () => ({
  assertCanSend: vi.fn().mockResolvedValue(undefined),
  readOnlyMessage: vi.fn().mockResolvedValue(null),
  sendFailure: (err: unknown) => ({ body: { error: String(err) }, status: 400 }),
  READ_ONLY_MESSAGE: 'read only',
}));

const app = new Hono().route('/api/announcements', announcementsRoute);

const baseAnnouncement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  status: 'sent',
  sendAt: null,
  requestAck: false,
  source: 'Hello',
  title: 'Test',
};

const smsChannel = { id: 'ch-1', platform: 'sms', platformConnectionId: 'pc-1', env: 'live' };
const slackChannel = { id: 'ch-2', platform: 'slack', platformConnectionId: 'pc-2', env: 'live' };

function makeDeliveryRow(channelId: string, channel: object, status = 'failed') {
  return { id: `dl-${channelId}`, announcementId: 'ann-1', channelId, status, channel };
}

beforeEach(() => {
  vi.clearAllMocks();
  getAnnouncementMock.mockResolvedValue(baseAnnouncement);
  resetDelivery.mockResolvedValue(true);
});

describe('POST /api/announcements/:id/retry-sms-failed', () => {
  it('returns 404 when announcement is not found', async () => {
    getAnnouncementMock.mockResolvedValue(null);
    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(404);
  });

  it('returns retried:0 when there are no failed SMS rows', async () => {
    // The DB filters by status='failed', so only failed rows come back.
    // This models: one failed Slack row + no failed SMS rows.
    listFailed.mockResolvedValue([
      makeDeliveryRow('ch-1', slackChannel, 'failed'), // slack, not SMS → filtered out
    ]);

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { retried: number };
    expect(body.retried).toBe(0);
    expect(addMock).not.toHaveBeenCalled();
  });

  it('returns 402 when credit balance is insufficient', async () => {
    listFailed.mockResolvedValue([makeDeliveryRow('ch-1', smsChannel)]);
    getConnection.mockResolvedValue({ meta: {} });
    getBalance.mockResolvedValue(0);

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(402);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Not enough SMS credits');
  });

  it('re-queues failed credits-path SMS channels and resets delivery status', async () => {
    listFailed.mockResolvedValue([makeDeliveryRow('ch-1', smsChannel)]);
    getConnection.mockResolvedValue({ meta: {} });
    getBalance.mockResolvedValue(5);

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { retried: number };
    expect(body.retried).toBe(1);

    // channelDispatchQueue.add was called with the correct job
    expect(addMock).toHaveBeenCalledWith('channel-dispatch', {
      announcementId: 'ann-1',
      channelId: 'ch-1',
      env: 'live',
      manual: true,
    });

    // delivery_log status reset to 'pending'
    expect(resetDelivery).toHaveBeenCalledWith(expect.anything(), 'org-1', 'ann-1', 'ch-1');
  });

  it('skips BYOK SMS channels (accountSid present) — only retries credits-path', async () => {
    const byokRow = makeDeliveryRow('ch-byok', { ...smsChannel, id: 'ch-byok' });
    listFailed.mockResolvedValue([byokRow]);
    getConnection.mockResolvedValue({ meta: { accountSid: 'ACcustomer' } }); // BYOK

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { retried: number };
    expect(body.retried).toBe(0);
    expect(addMock).not.toHaveBeenCalled();
  });

  it('retries multiple failed SMS channels when balance is sufficient', async () => {
    const ch2 = { id: 'ch-2', platform: 'sms', platformConnectionId: 'pc-2' };
    listFailed.mockResolvedValue([makeDeliveryRow('ch-1', smsChannel), makeDeliveryRow('ch-2', ch2)]);
    getConnection.mockResolvedValue({ meta: {} });
    getBalance.mockResolvedValue(10);

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { retried: number };
    expect(body.retried).toBe(2);
    expect(addMock).toHaveBeenCalledTimes(2);
  });
});
