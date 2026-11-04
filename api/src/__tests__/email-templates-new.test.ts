/**
 * Unit tests for newly added email templates.
 * No DB, no network — purely exercises template rendering.
 */

import { describe, it, expect } from 'vitest';
import {
  announcementApprovedEmail,
  announcementRejectedEmail,
  deliveryFailureSummaryEmail,
  planChangedEmail,
  planCancelledEmail,
} from '../services/email-templates.js';

describe('announcementApprovedEmail', () => {
  it('renders branded HTML with submitter name and title', () => {
    const html = announcementApprovedEmail({
      submitterName: 'Alice',
      announcementTitle: 'Q4 Update',
      dashboardUrl: 'https://app.example.com/announcements/123',
      appName: 'TestApp',
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('#C84000');
    expect(html).toContain('Alice');
    expect(html).toContain('Q4 Update');
    expect(html).toContain('approved');
    expect(html).toContain('https://app.example.com/announcements/123');
  });

  it('uses app name in header when provided', () => {
    const html = announcementApprovedEmail({
      submitterName: 'Bob',
      announcementTitle: 'Test',
      dashboardUrl: 'https://x.com',
      appName: 'MyPlatform',
    });
    expect(html).toContain('MyPlatform');
  });

  it('escapes HTML in announcement title', () => {
    const html = announcementApprovedEmail({
      submitterName: 'Alice',
      announcementTitle: '<script>alert(1)</script>',
      dashboardUrl: 'https://x.com',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('announcementRejectedEmail', () => {
  it('renders rejection reason when note is provided', () => {
    const html = announcementRejectedEmail({
      submitterName: 'Alice',
      announcementTitle: 'Q4 Update',
      reviewerName: 'Bob',
      note: 'Needs approval from legal first.',
      dashboardUrl: 'https://app.example.com/announcements/123',
      appName: 'TestApp',
    });
    expect(html).toContain('Bob');
    expect(html).toContain('Q4 Update');
    expect(html).toContain('Needs approval from legal first.');
    expect(html).toContain('revisions');
  });

  it('omits reviewer note block when note is null', () => {
    const html = announcementRejectedEmail({
      submitterName: 'Alice',
      announcementTitle: 'Q4 Update',
      reviewerName: 'Bob',
      note: null,
      dashboardUrl: 'https://x.com',
    });
    expect(html).not.toContain('Reviewer note');
    expect(html).toContain('Bob');
  });

  it('escapes HTML in note', () => {
    const html = announcementRejectedEmail({
      submitterName: 'Alice',
      announcementTitle: 'Title',
      reviewerName: 'Eve',
      note: '<b>Dangerous</b>',
      dashboardUrl: 'https://x.com',
    });
    expect(html).not.toContain('<b>Dangerous</b>');
    expect(html).toContain('&lt;b&gt;Dangerous&lt;/b&gt;');
  });
});

describe('deliveryFailureSummaryEmail', () => {
  it('renders correct failure counts and percentage', () => {
    const html = deliveryFailureSummaryEmail({
      submitterName: 'Alice',
      announcementTitle: 'Q4 Update',
      failedCount: 3,
      totalCount: 10,
      dashboardUrl: 'https://app.example.com/announcements/123',
    });
    expect(html).toContain('3');
    expect(html).toContain('10');
    expect(html).toContain('30%');
    expect(html).toContain('Q4 Update');
  });

  it('renders CTA link to dashboard', () => {
    const html = deliveryFailureSummaryEmail({
      submitterName: 'Alice',
      announcementTitle: 'Title',
      failedCount: 1,
      totalCount: 5,
      dashboardUrl: 'https://dash.example.com/ann/999',
    });
    expect(html).toContain('https://dash.example.com/ann/999');
  });
});

describe('planChangedEmail', () => {
  it('renders plan name and period', () => {
    const html = planChangedEmail({
      recipientName: 'Alice',
      newPlan: 'pro',
      period: 'monthly',
      billingUrl: 'https://app.example.com/settings/billing',
    });
    expect(html).toContain('Pro');
    expect(html).toContain('monthly');
    expect(html).toContain('Alice');
    expect(html).toContain('https://app.example.com/settings/billing');
  });

  it('capitalises the plan label', () => {
    const html = planChangedEmail({
      recipientName: 'Alice',
      newPlan: 'growth',
      period: 'annual',
      billingUrl: 'https://x.com',
    });
    expect(html).toContain('Growth');
    expect(html).toContain('annual');
  });
});

describe('planCancelledEmail', () => {
  it('renders plan name and cancellation message', () => {
    const html = planCancelledEmail({
      recipientName: 'Alice',
      planName: 'pro',
      billingUrl: 'https://app.example.com/settings/billing',
    });
    expect(html).toContain('Pro');
    expect(html).toContain('cancelled');
    expect(html).toContain('trial');
    expect(html).toContain('Alice');
  });
});
