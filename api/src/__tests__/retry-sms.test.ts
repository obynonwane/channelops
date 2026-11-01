/**
 * Tests for POST /api/announcements/:id/retry-sms-failed
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFindFirst, mockFindMany, mockUpdate, addMock, getAnnouncementMock } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockFindMany: vi.fn(),
  mockUpdate: vi.fn(),
  addMock: vi.fn().mockResolvedValue({ id: 'job-1' }),
  getAnnouncementMock: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  eq: vi.fn((_a, _b) => ({})),
  and: vi.fn((...args: unknown[]) => args),
  deliveryLog: {},
  platformConnections: {},
  smsCreditAccounts: {},
}));

vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({
    query: {
      deliveryLog:         { findMany: mockFindMany },
      platformConnections: { findFirst: mockFindFirst },
      smsCreditAccounts:   { findFirst: mockFindFirst },
    },
    update: mockUpdate,
  })),
}));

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

const app = new Hono().route('/api/announcements', announcementsRoute);

const baseAnnouncement = {
  id: 'ann-1', orgId: 'org-1', spaceId: 'sp-1', status: 'sent',
  sendAt: null, requestAck: false, source: 'Hello', title: 'Test',
};

const smsChannel  = { id: 'ch-1', platform: 'sms', platformConnectionId: 'pc-1' };
const slackChannel = { id: 'ch-2', platform: 'slack', platformConnectionId: 'pc-2' };

function makeDeliveryRow(channelId: string, channel: object, status = 'failed') {
  return { id: `dl-${channelId}`, announcementId: 'ann-1', channelId, status, channel };
}

beforeEach(() => {
  vi.clearAllMocks();
  getAnnouncementMock.mockResolvedValue(baseAnnouncement);
  mockUpdate.mockReturnValue({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) });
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
    mockFindMany.mockResolvedValue([
      makeDeliveryRow('ch-1', slackChannel, 'failed'),  // slack, not SMS → filtered out
    ]);

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = await res.json() as { retried: number };
    expect(body.retried).toBe(0);
    expect(addMock).not.toHaveBeenCalled();
  });

  it('returns 402 when credit balance is insufficient', async () => {
    mockFindMany.mockResolvedValue([makeDeliveryRow('ch-1', smsChannel)]);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve({ meta: {} });      // platformConnection: credits path
      if (call === 2) return Promise.resolve({ balance: 0 });    // smsCreditAccounts
      return Promise.resolve(null);
    });

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(402);
    const body = await res.json() as { error: string };
    expect(body.error).toContain('Insufficient SMS credits');
  });

  it('re-queues failed credits-path SMS channels and resets delivery status', async () => {
    mockFindMany.mockResolvedValue([makeDeliveryRow('ch-1', smsChannel)]);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve({ meta: {} });       // platformConnection: credits path
      if (call === 2) return Promise.resolve({ balance: 5 });     // smsCreditAccounts
      return Promise.resolve(null);
    });

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = await res.json() as { retried: number };
    expect(body.retried).toBe(1);

    // channelDispatchQueue.add was called with the correct job
    expect(addMock).toHaveBeenCalledWith('channel-dispatch', {
      announcementId: 'ann-1',
      channelId: 'ch-1',
      env: 'live',
    });

    // delivery_log status reset to 'pending'
    expect(mockUpdate).toHaveBeenCalled();
  });

  it('skips BYOK SMS channels (accountSid present) — only retries credits-path', async () => {
    const byokRow = makeDeliveryRow('ch-byok', { ...smsChannel, id: 'ch-byok' });
    mockFindMany.mockResolvedValue([byokRow]);
    mockFindFirst.mockResolvedValue({ meta: { accountSid: 'ACcustomer' } }); // BYOK

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = await res.json() as { retried: number };
    expect(body.retried).toBe(0);
    expect(addMock).not.toHaveBeenCalled();
  });

  it('retries multiple failed SMS channels when balance is sufficient', async () => {
    const ch2 = { id: 'ch-2', platform: 'sms', platformConnectionId: 'pc-2' };
    mockFindMany.mockResolvedValue([
      makeDeliveryRow('ch-1', smsChannel),
      makeDeliveryRow('ch-2', ch2),
    ]);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call <= 2) return Promise.resolve({ meta: {} });       // 2 platformConnections
      if (call === 3) return Promise.resolve({ balance: 10 });   // smsCreditAccounts
      return Promise.resolve(null);
    });

    const res = await app.request('/api/announcements/ann-1/retry-sms-failed', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = await res.json() as { retried: number };
    expect(body.retried).toBe(2);
    expect(addMock).toHaveBeenCalledTimes(2);
  });
});
