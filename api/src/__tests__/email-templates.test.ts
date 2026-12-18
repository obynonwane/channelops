/**
 * Unit tests for email-templates.ts
 * Verifies every template renders branded HTML with correct content.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  wrapEmail,
  passwordResetEmail,
  inviteEmail,
  approvalOooBackupEmail,
  approvalStuckEmail,
  ownerInactiveEmail,
  ackOverdueEmail,
  endpointDownEmail,
  endpointRecoveredEmail,
} from '../services/email-templates.js';

vi.stubEnv('APP_NAME', 'ChannelOps');
vi.stubEnv('APP_URL', 'https://app.channelops.io');

// ─── wrapEmail ────────────────────────────────────────────────────────────────

describe('wrapEmail', () => {
  it('includes the app name in the header', () => {
    const html = wrapEmail({ heading: 'Hello', body: '<p>Body</p>' });
    expect(html).toContain('ChannelOps');
  });

  it('includes the heading', () => {
    const html = wrapEmail({ heading: 'Test heading', body: '<p>x</p>' });
    expect(html).toContain('Test heading');
  });

  it('renders the CTA button with correct label and href', () => {
    const html = wrapEmail({
      heading: 'h',
      body: '<p>b</p>',
      cta: { label: 'Click me', url: 'https://example.com/go' },
    });
    expect(html).toContain('Click me');
    expect(html).toContain('https://example.com/go');
    expect(html).toContain('background:#C84000');
  });

  it('renders the footer with app URL', () => {
    // Hermetic: no web URL configured, so the built-in default is used.
    for (const k of ['WEB_APP_URL', 'NEXT_PUBLIC_APP_URL', 'APP_URL']) vi.stubEnv(k, '');
    try {
      const html = wrapEmail({ heading: 'h', body: '<p>b</p>' });
      expect(html).toContain('https://app.channelops.io');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('renders the footer with WEB_APP_URL when configured', () => {
    vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
    try {
      expect(wrapEmail({ heading: 'h', body: '<p>b</p>' })).toContain('https://app.example.com');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('renders preheader text when provided', () => {
    const html = wrapEmail({ heading: 'h', body: '<p>b</p>', preheader: 'Preview line here' });
    expect(html).toContain('Preview line here');
  });

  it('omits preheader span when not provided', () => {
    const html = wrapEmail({ heading: 'h', body: '<p>b</p>' });
    expect(html).not.toContain('mso-hide:all');
  });

  it('renders custom footer text', () => {
    const html = wrapEmail({ heading: 'h', body: '<p>b</p>', footerText: 'Custom footer note.' });
    expect(html).toContain('Custom footer note.');
  });

  it('escapes HTML in heading to prevent XSS', () => {
    const html = wrapEmail({ heading: '<script>alert(1)</script>', body: '<p>b</p>' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('is a valid DOCTYPE HTML document', () => {
    const html = wrapEmail({ heading: 'h', body: '<p>b</p>' });
    expect(html.trim()).toMatch(/^<!DOCTYPE html>/i);
    expect(html).toContain('</html>');
  });

  it('uses table-based layout for email-client compatibility', () => {
    const html = wrapEmail({ heading: 'h', body: '<p>b</p>' });
    expect(html).toContain('<table');
    expect(html).toContain('role="presentation"');
  });
});

// ─── passwordResetEmail ──────────────────────────────────────────────────────

describe('passwordResetEmail', () => {
  it('includes the user name', () => {
    const html = passwordResetEmail({ name: 'Ada', url: 'https://example.com/reset' });
    expect(html).toContain('Ada');
  });

  it('includes the reset URL as the CTA href', () => {
    const html = passwordResetEmail({ name: 'Ada', url: 'https://example.com/reset/abc123' });
    expect(html).toContain('https://example.com/reset/abc123');
  });

  it('mentions the 1-hour expiry', () => {
    const html = passwordResetEmail({ name: 'Ada', url: 'https://example.com/reset' });
    expect(html).toContain('1 hour');
  });

  it('contains a safety disclaimer for unrequested resets', () => {
    const html = passwordResetEmail({ name: 'Ada', url: 'https://example.com/reset' });
    expect(html.toLowerCase()).toContain("didn't request");
  });

  it('wraps in branded template (has ChannelOps header)', () => {
    const html = passwordResetEmail({ name: 'Ada', url: 'x' });
    expect(html).toContain('ChannelOps');
    expect(html).toContain('#C84000');
  });
});

// ─── inviteEmail ─────────────────────────────────────────────────────────────

describe('inviteEmail', () => {
  const baseOpts = {
    inviterName: 'Bob Smith',
    orgName: 'Acme Corp',
    spaces: [{ name: 'Default', role: 'space_operator' }],
    inviteUrl: 'https://example.com/invite/tok123',
  };

  it('includes inviter name', () => {
    const html = inviteEmail(baseOpts);
    expect(html).toContain('Bob Smith');
  });

  it('includes org name in heading', () => {
    const html = inviteEmail(baseOpts);
    expect(html).toContain('Acme Corp');
  });

  it('includes the accept-invite URL', () => {
    const html = inviteEmail(baseOpts);
    expect(html).toContain('https://example.com/invite/tok123');
  });

  it('renders space name and role label', () => {
    const html = inviteEmail(baseOpts);
    expect(html).toContain('Default');
    expect(html).toContain('Operator');
  });

  it('shows no space list when spaces array is empty', () => {
    const html = inviteEmail({ ...baseOpts, spaces: [] });
    expect(html).not.toContain("You'll have access to");
  });

  it('mentions the 7-day expiry', () => {
    const html = inviteEmail(baseOpts);
    expect(html).toContain('7 days');
  });
});

// ─── approvalOooBackupEmail ───────────────────────────────────────────────────

describe('approvalOooBackupEmail', () => {
  it('greets the backup by name', () => {
    const html = approvalOooBackupEmail({
      backupName: 'Carol',
      announcementUrl: 'https://app.channelops.io/announcements/ann1',
    });
    expect(html).toContain('Carol');
  });

  it('contains a link to the announcement', () => {
    const html = approvalOooBackupEmail({
      backupName: 'Carol',
      announcementUrl: 'https://app.channelops.io/announcements/ann1',
    });
    expect(html).toContain('https://app.channelops.io/announcements/ann1');
  });

  it('mentions OOO context', () => {
    const html = approvalOooBackupEmail({ backupName: 'Carol', announcementUrl: 'x' });
    expect(html.toLowerCase()).toContain('out of office');
  });
});

// ─── approvalStuckEmail ──────────────────────────────────────────────────────

describe('approvalStuckEmail', () => {
  const opts = {
    adminName: 'Dave',
    announcementTitle: 'Q4 Partner Update',
    hoursStuck: 24,
    announcementUrl: 'https://app.channelops.io/announcements/ann2',
  };

  it('greets the admin by name', () => {
    const html = approvalStuckEmail(opts);
    expect(html).toContain('Dave');
  });

  it('includes the announcement title', () => {
    const html = approvalStuckEmail(opts);
    expect(html).toContain('Q4 Partner Update');
  });

  it('shows the hours the announcement has been stuck', () => {
    const html = approvalStuckEmail(opts);
    expect(html).toContain('24 hours');
  });

  it('contains the announcement URL for the CTA', () => {
    const html = approvalStuckEmail(opts);
    expect(html).toContain(opts.announcementUrl);
  });

  it('escapes announcement title to prevent XSS', () => {
    const html = approvalStuckEmail({ ...opts, announcementTitle: '<img src=x>' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

// ─── ownerInactiveEmail ───────────────────────────────────────────────────────

describe('ownerInactiveEmail', () => {
  const opts = {
    adminName: 'Eve',
    ownerEmail: 'owner@acme.com',
    orgName: 'Acme Corp',
    teamSettingsUrl: 'https://app.channelops.io/settings/team',
  };

  it('greets the admin', () => {
    const html = ownerInactiveEmail(opts);
    expect(html).toContain('Eve');
  });

  it('shows the inactive owner email', () => {
    const html = ownerInactiveEmail(opts);
    expect(html).toContain('owner@acme.com');
  });

  it('shows the org name', () => {
    const html = ownerInactiveEmail(opts);
    expect(html).toContain('Acme Corp');
  });

  it('links to team settings', () => {
    const html = ownerInactiveEmail(opts);
    expect(html).toContain('https://app.channelops.io/settings/team');
  });

  it('mentions 7 days', () => {
    const html = ownerInactiveEmail(opts);
    expect(html).toContain('7 days');
  });
});

// ─── ackOverdueEmail ─────────────────────────────────────────────────────────

describe('ackOverdueEmail', () => {
  const opts = {
    announcementTitle: 'Network Maintenance Notice',
    ackUrl: 'https://app.channelops.io/ack/token123',
    extendUrl: 'https://app.channelops.io/ack/extend?token=token123',
  };

  it('includes the announcement title', () => {
    const html = ackOverdueEmail(opts);
    expect(html).toContain('Network Maintenance Notice');
  });

  it('contains the acknowledgment URL', () => {
    const html = ackOverdueEmail(opts);
    expect(html).toContain('https://app.channelops.io/ack/token123');
  });

  it('contains the extension URL', () => {
    const html = ackOverdueEmail(opts);
    expect(html).toContain('https://app.channelops.io/ack/extend?token=token123');
  });

  it('uses urgent language', () => {
    const html = ackOverdueEmail(opts);
    expect(html.toLowerCase()).toContain('overdue');
  });
});

// ─── endpointDownEmail ───────────────────────────────────────────────────────

describe('endpointDownEmail', () => {
  const opts = {
    monitorName: 'API Health',
    monitorUrl: 'https://app.channelops.io/endpoint-monitors',
    statusCode: 503,
    errorMessage: 'Service Unavailable',
    checkedAt: '2026-11-04T10:00:00Z',
  };

  it('includes the monitor name in the heading', () => {
    const html = endpointDownEmail(opts);
    expect(html).toContain('API Health');
    expect(html).toContain('is down');
  });

  it('shows the status code', () => {
    const html = endpointDownEmail(opts);
    expect(html).toContain('503');
  });

  it('shows the error message', () => {
    const html = endpointDownEmail(opts);
    expect(html).toContain('Service Unavailable');
  });

  it('renders a red-tinted alert box', () => {
    const html = endpointDownEmail(opts);
    expect(html).toContain('#FFF5F5');
  });

  it('handles null statusCode and errorMessage gracefully', () => {
    const html = endpointDownEmail({ ...opts, statusCode: null, errorMessage: null });
    expect(html).toContain('API Health');
    expect(html).toContain('is down');
  });

  it('contains a link to the monitor', () => {
    const html = endpointDownEmail(opts);
    expect(html).toContain('https://app.channelops.io/endpoint-monitors');
  });
});

// ─── endpointRecoveredEmail ───────────────────────────────────────────────────

describe('endpointRecoveredEmail', () => {
  const opts = {
    monitorName: 'API Health',
    monitorUrl: 'https://app.channelops.io/endpoint-monitors',
    responseMs: 142,
    recoveredAt: '2026-11-04T10:30:00Z',
  };

  it('includes the monitor name and UP status', () => {
    const html = endpointRecoveredEmail(opts);
    expect(html).toContain('API Health');
    expect(html).toContain('is back up');
  });

  it('shows the response time', () => {
    const html = endpointRecoveredEmail(opts);
    expect(html).toContain('142 ms');
  });

  it('shows the recovery timestamp', () => {
    const html = endpointRecoveredEmail(opts);
    expect(html).toContain('2026-11-04T10:30:00Z');
  });

  it('renders a green-tinted recovery box', () => {
    const html = endpointRecoveredEmail(opts);
    expect(html).toContain('#F0FDF4');
  });

  it('handles null responseMs gracefully', () => {
    const html = endpointRecoveredEmail({ ...opts, responseMs: null });
    expect(html).toContain('API Health');
    expect(html).not.toContain('null');
  });
});
