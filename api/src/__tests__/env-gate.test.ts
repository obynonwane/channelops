/**
 * env-gate unit tests — verifies that the dispatcher always passes the correct
 * `env` tag in the BullMQ job, and that test sends receive higher priority.
 *
 * BullMQ queues are mocked so no Redis connection is needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock must be declared before importing the module that uses it.
const addMock = vi.fn().mockResolvedValue({ id: 'mock-job-id' });

vi.mock('../queues.js', () => ({
  announcementQueue: { add: addMock },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

// Import after mock is registered
const { dispatchAnnouncement } = await import('../services/dispatcher.js');

beforeEach(() => {
  addMock.mockClear();
});

describe('dispatchAnnouncement — env tagging', () => {
  it('defaults to env=live when no env arg given', async () => {
    await dispatchAnnouncement('ann-1');
    const [jobName, payload] = addMock.mock.calls[0] as [string, { env: string }];
    expect(payload.env).toBe('live');
    expect(jobName).toContain('live');
  });

  it('passes env=test when explicitly requested', async () => {
    await dispatchAnnouncement('ann-2', 'test');
    const [jobName, payload] = addMock.mock.calls[0] as [string, { env: string }];
    expect(payload.env).toBe('test');
    expect(jobName).toContain('test');
  });

  it('passes env=live when explicitly requested', async () => {
    await dispatchAnnouncement('ann-3', 'live');
    const [, payload] = addMock.mock.calls[0] as [string, { env: string }];
    expect(payload.env).toBe('live');
  });

  it('includes announcementId in both the job name and payload', async () => {
    const id = 'ann-42';
    await dispatchAnnouncement(id, 'live');
    const [jobName, payload] = addMock.mock.calls[0] as [string, { announcementId: string }];
    expect(jobName).toContain(id);
    expect(payload.announcementId).toBe(id);
  });
});

describe('dispatchAnnouncement — priority', () => {
  it('test sends have lower numeric priority value (higher BullMQ priority) than live', async () => {
    await dispatchAnnouncement('ann-t', 'test');
    const [, , optionsT] = addMock.mock.calls[0] as [string, unknown, { priority: number }];

    addMock.mockClear();

    await dispatchAnnouncement('ann-l', 'live');
    const [, , optionsL] = addMock.mock.calls[0] as [string, unknown, { priority: number }];

    // In BullMQ, lower number = higher priority
    expect(optionsT.priority).toBeLessThan(optionsL.priority);
  });
});

describe('dispatchAnnouncement — delay forwarding', () => {
  it('passes delay to BullMQ when provided', async () => {
    await dispatchAnnouncement('ann-delayed', 'live', 60_000);
    const [, , options] = addMock.mock.calls[0] as [string, unknown, { delay?: number }];
    expect(options.delay).toBe(60_000);
  });

  it('omits delay when not provided', async () => {
    await dispatchAnnouncement('ann-no-delay', 'live');
    const [, , options] = addMock.mock.calls[0] as [string, unknown, { delay?: number }];
    expect(options.delay).toBeUndefined();
  });
});

describe('dispatchAnnouncement — return value', () => {
  it('returns the job id from BullMQ', async () => {
    const result = await dispatchAnnouncement('ann-ret');
    expect(result).toBe('mock-job-id');
  });

  it('falls back to announcementId when job.id is falsy', async () => {
    addMock.mockResolvedValueOnce({ id: null });
    const result = await dispatchAnnouncement('ann-fallback');
    expect(result).toBe('ann-fallback');
  });
});
