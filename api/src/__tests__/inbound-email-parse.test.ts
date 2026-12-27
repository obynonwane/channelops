import { describe, expect, it } from 'vitest';
import { isAutomatic, plainTextOf, splitReply } from '../services/inbound-email/reply-text.js';
import { tokensIn } from '../services/inbound-email/reply-address.js';

describe('splitReply', () => {
  it.each([
    ['an English attribution line', 'Yes.\n\nOn Mon, 27 Dec 2026 at 10:00, Acme <a@b.c> wrote:\n> Hello'],
    ['a German attribution line', 'Yes.\n\nAm 27.12.2026 um 10:00 schrieb Acme <a@b.c>:\n> Hallo'],
    ['quoted lines', 'Yes.\n> Hello\n> there'],
    ['an original-message divider', 'Yes.\n\n-----Original Message-----\nFrom: Acme\nSent: Monday'],
    [
      'a wrapped attribution line',
      'Yes.\n\nOn Mon, 27 Dec 2026 at 10:00, Acme Corporation Operations <ops@acme.example>\nwrote:\n> Hello',
    ],
    ['an Outlook header block', 'Yes.\n\nFrom: Acme <a@b.c>\nSent: Monday\nTo: Ada\nSubject: Hello\n\nHello'],
  ])('keeps what was written apart from %s', (_name, text) => {
    const { visible, quoted } = splitReply(text);
    expect(visible).toBe('Yes.');
    expect(quoted.length).toBeGreaterThan(0);
  });

  it('keeps the whole text when there is no quoted history', () => {
    expect(splitReply('Just this.')).toEqual({ visible: 'Just this.', quoted: '' });
  });

  it('does not cut a message at a From: line that is not a header block', () => {
    const text = 'Notes\nFrom: the field team we heard it works.\nThanks';
    expect(splitReply(text)).toEqual({ visible: text, quoted: '' });
  });

  it('shows the whole message when it is only quoted text', () => {
    const text = '> everything is quoted';
    expect(splitReply(text).visible).toBe(text);
  });
});

describe('plainTextOf', () => {
  it('prefers the text part', () => {
    expect(plainTextOf({ text: 'plain', html: '<p>html</p>' })).toBe('plain');
  });

  it('turns html into text and keeps no markup or script', () => {
    const text = plainTextOf({
      text: null,
      html: '<style>p{}</style><p>Hi &amp; bye</p><script>alert(1)</script><br>Next',
    });
    expect(text).toBe('Hi & bye\n\nNext');
    expect(text).not.toContain('<');
    expect(text).not.toContain('alert');
  });

  it('decodes numeric entities and ignores impossible ones', () => {
    expect(plainTextOf({ text: null, html: '<p>It&#8217;s &#x27;ok&#x27; &#99999999999;</p>' })).toBe("It’s 'ok'");
  });

  it('stops at a size limit', () => {
    expect(plainTextOf({ text: 'x'.repeat(500_000), html: null }).length).toBe(100_000);
  });
});

describe('isAutomatic', () => {
  it.each([
    [{ 'auto-submitted': 'auto-replied' }, true],
    [{ 'auto-submitted': 'no' }, false],
    [{ 'x-autoreply': 'yes' }, true],
    [{ precedence: 'bulk' }, true],
    [{ precedence: 'auto_reply' }, true],
    [{}, false],
  ])('%j is %s', (headers, expected) => {
    expect(isAutomatic(headers)).toBe(expected);
  });
});

describe('tokensIn', () => {
  it('finds the token and the lower-cased domain', () => {
    expect(tokensIn(['r+AbCdEfGhIjKlMnOpQrStUv@Inbound.Example.com'])).toEqual([
      { token: 'AbCdEfGhIjKlMnOpQrStUv', domain: 'inbound.example.com' },
    ]);
  });

  it('ignores addresses that are not reply addresses', () => {
    expect(tokensIn(['ada@example.com', 'r+short@x.com', 'support@inbound.example.com', 'r+@x.com'])).toEqual([]);
  });
});
