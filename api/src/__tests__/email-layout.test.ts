import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { createTransport, sendMail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn().mockResolvedValue({ messageId: 'id-1' }),
}));
vi.mock('nodemailer', () => ({ default: { createTransport }, createTransport }));

import { sendEmail } from '../services/mailer.js';
import {
  ackReminderEmail,
  designatedContactEmail,
  slackInstallRequestEmail,
  textToHtml,
  withBrandedLayout,
  wrapEmail,
} from '../services/email-templates.js';

beforeEach(() => {
  createTransport.mockReset().mockReturnValue({ sendMail });
  sendMail.mockClear();
  vi.stubEnv('EMAIL_PROVIDER', 'smtp');
  vi.stubEnv('DEV_SMTP_HOST', 'localhost');
  vi.stubEnv('DEV_SMTP_PORT', '1025');
  vi.stubEnv('DEV_SMTP_USERNAME', '');
  vi.stubEnv('DEV_SMTP_PASSWORD', '');
});
afterEach(() => vi.unstubAllEnvs());

const sent = () => sendMail.mock.calls[0]![0] as { html?: string; text?: string };

describe('textToHtml', () => {
  it('makes paragraphs, keeps line breaks and turns web addresses into links', () => {
    const html = textToHtml('First line\nsecond line\n\nSee https://example.com/a?b=1.');
    expect(html.match(/<p /g)).toHaveLength(2);
    expect(html).toContain('First line<br>second line');
    expect(html).toContain('<a href="https://example.com/a?b=1"');
  });

  it('escapes markup in the text', () => {
    expect(textToHtml('<script>x</script>')).toContain('&lt;script&gt;');
  });
});

describe('withBrandedLayout', () => {
  it('leaves a full HTML document alone', () => {
    const doc = '<!DOCTYPE html><html><body>hi</body></html>';
    expect(withBrandedLayout({ subject: 's', html: doc })).toBe(doc);
  });

  it('wraps a bare fragment, using the subject as the heading', () => {
    const html = withBrandedLayout({ subject: 'Hello there', html: '<p>Body</p>' });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('Hello there');
    expect(html).toContain('<p>Body</p>');
  });

  it('builds the page from plain text when there is no html', () => {
    expect(withBrandedLayout({ subject: 's', text: 'Line one\n\nLine two' })).toContain('Line two');
  });

  it('returns nothing when there is neither html nor text', () => {
    expect(withBrandedLayout({ subject: 's' })).toBeUndefined();
  });
});

describe('sendEmail layout', () => {
  it('gives a text-only email the standard layout and keeps the text', async () => {
    await sendEmail({ to: 'a@example.com', subject: 'Heads up', text: 'Plain words', fromName: 'X' });
    expect(sent().html).toContain('Heads up');
    expect(sent().html).toContain('Plain words');
    expect(sent().text).toBe('Plain words');
  });

  it('does not wrap a message sent as plain', async () => {
    await sendEmail({ to: 'a@example.com', subject: 'Reply', text: 'Thanks!', plain: true, fromName: 'X' });
    expect(sent().html).toBeUndefined();
  });
});

describe('layout pieces', () => {
  it('shows facts in a panel, small print under the button and a quiet second link', () => {
    const html = wrapEmail({
      heading: 'h',
      body: '<p>b</p>',
      details: [{ label: 'Status', value: '<503>' }],
      cta: { label: 'Go', url: 'https://example.com/go' },
      secondaryLink: { prefix: 'Need more time?', label: 'Ask', url: 'https://example.com/more' },
      note: 'Ignore this if it was not you.',
    });
    expect(html).toContain('Status');
    expect(html).toContain('&lt;503&gt;');
    expect(html).toContain('Button not working?');
    expect(html.indexOf('Go')).toBeLessThan(html.indexOf('Need more time?'));
    expect(html.indexOf('Need more time?')).toBeLessThan(html.indexOf('Ignore this if it was not you.'));
  });

  it('can leave the header out and replace the footer', () => {
    const html = wrapEmail({ heading: 'h', body: '', hideHeader: true, footerHtml: '<p>Custom foot</p>' });
    expect(html).toContain('Custom foot');
    expect(html).not.toContain('Open ChannelOps');
  });

  it('does not send a partner to the dashboard from their reminder', () => {
    const html = ackReminderEmail({ partnerName: 'Ada', confirmUrl: 'https://x/ack/1', extendUrl: 'https://x/e' });
    expect(html).toContain('https://x/ack/1');
    expect(html).toContain('Request an extension');
    expect(html).not.toContain('Open ChannelOps');
  });

  it('escapes names typed by people', () => {
    expect(designatedContactEmail({ partnerName: '<b>Acme</b>' })).toContain('&lt;b&gt;Acme');
    expect(slackInstallRequestEmail({ senderName: '<i>Bob', workspaceName: null, installUrl: 'https://x' })).toContain(
      '&lt;i&gt;Bob',
    );
  });
});

describe('quotes and addresses typed by people', () => {
  it('cannot break out of an attribute through the logo address or the organisation name', () => {
    const html = wrapEmail({
      heading: 'h',
      body: '',
      logoUrl: 'https://a.example/x"><a href="https://evil.example">Verify',
      appName: 'Acme" onerror="x',
    });
    expect(html).not.toContain('<a href="https://evil.example"');
    expect(html).toContain('&quot;');
  });

  it('keeps a whole address in a link, including its query', () => {
    const html = textToHtml('Open https://example.com/p?a=1&b=2 now');
    expect(html).toContain('href="https://example.com/p?a=1&amp;b=2"');
    expect(html).toContain('>https://example.com/p?a=1&amp;b=2</a> now');
  });
});
