import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail: h.sendEmail }));
vi.mock('../lib/get-org-credentials.js', () => ({ getOrgCredential: vi.fn().mockResolvedValue(null) }));

import { sendEmailMessage } from '../senders/email.js';
import { readStoredDesign, type StoredDesign } from '../lib/email-design.js';
import { fillMarkers } from '../lib/email-design-markers.js';

const design: StoredDesign = {
  accent: '#00AA55',
  shells: {
    plain: {
      html: '<h1>%%SUBJECT%%</h1><div>%%BODY%%</div><i>%%ORG_NAME%%</i><a href="%%UNSUBSCRIBE_URL%%">u</a>',
      text: '%%BODY%%\n--\n%%UNSUBSCRIBE_URL%%',
    },
    ack: {
      html: '<h1>%%SUBJECT%%</h1><div>%%BODY%%</div><a href="%%CONFIRM_URL%%">c</a><a href="%%EXTEND_URL%%">e</a><a href="%%UNSUBSCRIBE_URL%%">u</a>',
      text: '%%BODY%%\n%%CONFIRM_URL%%\n%%EXTEND_URL%%\n%%UNSUBSCRIBE_URL%%',
    },
  },
};

const ctx = {
  orgFromName: 'Acme',
  orgId: 'org-1',
  branding: { displayName: 'Acme Co', logoUrl: null },
  brandedReach: { showLogoInEmail: true, showBrandInEmail: true, customEmailFooter: 'Custom footer' },
};

const sent = () => h.sendEmail.mock.calls[0]![0] as { subject: string; html: string; text: string };

beforeEach(() => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'a-test-secret-of-at-least-32-chars!!');
  h.sendEmail.mockReset().mockResolvedValue('msg-1');
  vi.stubEnv('WEB_APP_URL', 'https://app.example.test');
  vi.stubEnv('APP_URL', 'https://api.example.test');
});

describe('an email with a design', () => {
  it('sends the stored layout with this recipient’s subject, message, organisation and unsubscribe link', async () => {
    await sendEmailMessage(
      'from@a.test',
      'A',
      'to@b.test',
      { title: 'T', text: 'Hi <b>there</b>\n\nhttps://x.test/a?b=1&c=2', design },
      ctx,
    );
    const { subject, html, text } = sent();
    expect(subject).toBe('T');
    expect(html).toContain('<h1>T</h1>');
    expect(html).toContain('Hi &lt;b&gt;there&lt;/b&gt;');
    expect(html).toContain('color:#00AA55');
    expect(html).toContain('<i>Acme Co</i>');
    expect(html).toMatch(/href="https:\/\/app\.example\.test\/unsubscribe\/[\w.-]+"/);
    expect(html).not.toContain('%%');
    expect(html).not.toContain('Custom footer');
    expect(text).toContain('Hi <b>there</b>');
    expect(text).not.toContain('%%');
  });

  it('uses the layout with the confirmation button only for a recipient who has a confirmation link', async () => {
    await sendEmailMessage(
      'from@a.test',
      'A',
      'to@b.test',
      { title: 'T', text: 'Hi', design },
      { ...ctx, ackToken: 'tok1' },
    );
    const { html, text } = sent();
    expect(html).toContain('href="https://api.example.test/ack/tok1"');
    expect(html).toContain('href="https://api.example.test/ack/extend?token=tok1"');
    expect(text).toContain('https://api.example.test/ack/tok1');
    h.sendEmail.mockClear();
    await sendEmailMessage('from@a.test', 'A', 'to@b.test', { title: 'T', text: 'Hi', design }, ctx);
    expect(sent().html).not.toContain('/ack/');
  });

  it('keeps a subject that looks like a marker as plain text', async () => {
    await sendEmailMessage(
      'from@a.test',
      'A',
      'to@b.test',
      { title: 'T', text: 'Hi', subject: '%%BODY%% & more', design },
      ctx,
    );
    expect(sent().html).toContain('<h1>%%BODY%% &amp; more</h1>');
  });
});

describe('an email with no design', () => {
  it('keeps the standard layout, the organisation’s footer and the plain-text links', async () => {
    await sendEmailMessage(
      'from@a.test',
      'A',
      'to@b.test',
      { title: 'T', text: 'Hello' },
      { ...ctx, ackToken: 'tok2' },
    );
    const { html, text } = sent();
    expect(html).toContain('Custom footer');
    expect(html).toContain('You received this message from Acme Co.');
    expect(html).toContain("Confirm you've seen this");
    expect(text).toContain(
      "Hello\n\nTo confirm you've received and actioned this message:\nhttps://api.example.test/ack/tok2\n\nNeed more time? https://api.example.test/ack/extend?token=tok2\n\n---\nTo unsubscribe, visit: https://app.example.test/unsubscribe/",
    );
  });
});

describe('reading the stored layout', () => {
  it('returns it for a good payload and null for none, for a broken one and for one cut short', () => {
    expect(readStoredDesign({ title: 'T', text: 'x', design })).toEqual(design);
    expect(readStoredDesign({ title: 'T', text: 'x' })).toBeNull();
    expect(readStoredDesign(null)).toBeNull();
    expect(readStoredDesign({ design: { accent: '#fff' } })).toBeNull();
    expect(
      readStoredDesign({
        design: { accent: '#fff', shells: { plain: { html: 1, text: 'x' }, ack: design.shells.ack } },
      }),
    ).toBeNull();
  });

  it('fills a value that looks like a marker only once', () => {
    expect(fillMarkers('%%SUBJECT%% %%BODY%%', { subject: '%%BODY%%', body: 'B' }, 'text')).toBe('%%BODY%% B');
  });
});

describe('the marker code', () => {
  it('is the same as the api’s copy, which writes the markers into stored layouts', async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const apiCopy = new URL('../../../api/src/services/email-design/markers.ts', import.meta.url);
    if (!existsSync(apiCopy)) return;
    const ours = new URL('../lib/email-design-markers.ts', import.meta.url);
    expect(readFileSync(ours, 'utf8')).toBe(readFileSync(apiCopy, 'utf8'));
  });
});
