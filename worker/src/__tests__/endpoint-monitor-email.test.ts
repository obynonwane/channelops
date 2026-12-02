/**
 * Tests that endpoint-monitor processor sends branded HTML emails via sendEmail()
 * for DOWN and RECOVERY events.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockSendEmail = vi.fn();

/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../processors/monitor-rules.js', () => ({ evaluateMonitorRules: vi.fn().mockResolvedValue(undefined) }));

// DB mock — all queries go through db.query.*.findFirst or db.insert / db.update
const mockMonitorFindFirst = vi.fn();
const mockWindowFindFirst = vi.fn();
const mockResultFindFirst = vi.fn();
const mockInsertValues = vi.fn().mockResolvedValue([]);
const mockInsert = vi.fn().mockReturnValue({ values: mockInsertValues });
const mockUpdateWhere = vi.fn().mockResolvedValue([]);
const mockUpdateSet = vi.fn().mockReturnValue({ where: mockUpdateWhere });
const mockUpdate = vi.fn().mockReturnValue({ set: mockUpdateSet });

vi.mock('../db/index.js', () => ({
  createDb: vi.fn().mockReturnValue({
    query: {
      endpointMonitors: { findFirst: mockMonitorFindFirst },
      endpointMonitorMaintenanceWindows: { findFirst: mockWindowFindFirst },
      endpointMonitorResults: { findFirst: mockResultFindFirst },
    },
    insert: mockInsert,
    update: mockUpdate,
  }),
  endpointMonitors: {},
  endpointMonitorResults: {},
  endpointMonitorMaintenanceWindows: {},
}));

function makeMonitor(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mon1',
    orgId: 'org1',
    name: 'API Health',
    url: 'https://api.example.com/health',
    method: 'GET',
    expectedStatus: 200,
    timeoutMs: 5000,
    headers: null,
    body: null,
    bodyCheck: null,
    bodyCheckType: null,
    responseTimeThresholdMs: null,
    followRedirects: true,
    paused: false,
    lastStatus: 'up',
    consecutiveFailures: 0,
    failThreshold: 1,
    alertContacts: ['ops@acme.com'],
    alertOnRecovery: true,
    currentIncidentStart: null,
    ...overrides,
  };
}

describe('endpoint-monitor — DOWN email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-down');
    mockInsertValues.mockResolvedValue([{ id: 'r1' }]);
    mockUpdateWhere.mockResolvedValue([]);
    // No maintenance window
    mockWindowFindFirst.mockResolvedValue(null);
    // No previous result (first check → wasUp = true)
    mockResultFindFirst.mockResolvedValue(null);
    // DOWN response from upstream
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: vi.fn().mockResolvedValue('Service Unavailable'),
        headers: { get: () => null },
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sends a branded HTML DOWN email via sendEmail when threshold is crossed', async () => {
    // Monitor was up, 0 failures before, threshold=1 → first failure crosses threshold
    mockMonitorFindFirst.mockResolvedValue(makeMonitor({ lastStatus: 'up', consecutiveFailures: 0, failThreshold: 1 }));

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.to).toEqual(['ops@acme.com']);
    expect(call.subject).toContain('DOWN');
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('#C84000');
    expect(call.html).toContain('API Health');
  });

  it('does not send if threshold not yet crossed (failThreshold=2, 0 prior failures)', async () => {
    // After 1 failure, newFailures=1 < failThreshold=2 → shouldAlert=false
    mockMonitorFindFirst.mockResolvedValue(makeMonitor({ lastStatus: 'up', consecutiveFailures: 0, failThreshold: 2 }));

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('does not send if already in a failure run (threshold already crossed)', async () => {
    // consecutiveFailures(1) >= failThreshold(1) → shouldAlert = false
    mockMonitorFindFirst.mockResolvedValue(
      makeMonitor({ lastStatus: 'down', consecutiveFailures: 1, failThreshold: 1 }),
    );

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

describe('endpoint-monitor — RECOVERY email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-recovery');
    mockInsertValues.mockResolvedValue([{ id: 'r2' }]);
    mockUpdateWhere.mockResolvedValue([]);
    // No maintenance window
    mockWindowFindFirst.mockResolvedValue(null);
    // UP response from upstream
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue('{"status":"ok"}'),
        headers: { get: () => null },
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sends a branded HTML recovery email when endpoint comes back up', async () => {
    // Was down (prevResult.isUp = false) with 2 prior failures → recovered = true
    mockMonitorFindFirst.mockResolvedValue(
      makeMonitor({ lastStatus: 'down', consecutiveFailures: 2, alertOnRecovery: true }),
    );
    // Previous result shows it was down
    mockResultFindFirst.mockResolvedValue({ isUp: false });

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.subject).toContain('recovered');
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('API Health');
    expect(call.html).toContain('#F0FDF4');
  });

  it('does not send recovery email when alertOnRecovery=false', async () => {
    mockMonitorFindFirst.mockResolvedValue(
      makeMonitor({ lastStatus: 'down', consecutiveFailures: 1, alertOnRecovery: false }),
    );
    mockResultFindFirst.mockResolvedValue({ isUp: false });

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('does not send if endpoint was already up (not a recovery)', async () => {
    // prevResult.isUp = true → recovered = false
    mockMonitorFindFirst.mockResolvedValue(
      makeMonitor({ lastStatus: 'up', consecutiveFailures: 0, alertOnRecovery: true }),
    );
    mockResultFindFirst.mockResolvedValue({ isUp: true });

    const { processEndpointMonitorCheck } = await import('../processors/endpoint-monitor.js');
    await processEndpointMonitorCheck({ monitorId: 'mon1' });

    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
