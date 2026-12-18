import { describe, it, expect } from 'vitest';
import {
  statTiles,
  textToHtml,
  withBrandedLayout,
  scheduledReportEmail,
  monitorRuleFiredEmail,
} from '../services/email-templates.js';

describe('worker email layout', () => {
  it('lays numbers out in rows of two tiles', () => {
    const html = statTiles([
      { value: 1, label: 'A' },
      { value: 2, label: 'B' },
      { value: 3, label: 'C' },
    ]);
    expect(html.match(/<tr><td width="50%"/g)).toHaveLength(2);
    expect(html).toContain('>C<');
  });

  it('wraps plain text and leaves a full document alone', () => {
    expect(withBrandedLayout({ subject: 'Hi', text: 'Body https://x.example/a' })).toContain(
      '<a href="https://x.example/a"',
    );
    const doc = '<!doctype html><html></html>';
    expect(withBrandedLayout({ subject: 'Hi', html: doc })).toBe(doc);
  });

  it('escapes text', () => {
    expect(textToHtml('<b>')).toContain('&lt;b&gt;');
  });

  it('describes a report with its period and a link', () => {
    const html = scheduledReportEmail({
      reportName: 'Weekly',
      frequency: 'weekly',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-08',
      analyticsUrl: 'https://app.example.com/analytics',
    });
    expect(html).toContain('2026-12-01 to 2026-12-08');
    expect(html).toContain('https://app.example.com/analytics');
  });

  it('shows a monitor problem in the red panel and a recovery in the green one', () => {
    const base = { statusCode: 200, responseTimeMs: 12, monitorUrl: 'https://x', error: null };
    expect(monitorRuleFiredEmail({ ...base, isUp: false })).toContain('#FFF5F5');
    expect(monitorRuleFiredEmail({ ...base, isUp: true })).toContain('#F0FDF4');
  });
});
