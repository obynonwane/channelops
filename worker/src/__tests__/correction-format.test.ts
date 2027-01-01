import { describe, expect, it } from 'vitest';
import { toDiscord, toSlack, toTelegram } from '../lib/correction-format.js';

describe('toSlack', () => {
  it('converts bold, italic, strike, code and links', () => {
    expect(toSlack('**a** *b* ~~c~~ `d` [e](https://x.test/?a=1&b=2)')).toBe(
      '*a* _b_ ~c~ `d` <https://x.test/?a=1&amp;b=2|e>',
    );
  });
  it('converts lists, headings and quotes', () => {
    expect(toSlack('## Title\n- one\n- two\n> said\n> more')).toBe('*Title*\n• one\n• two\n> said\n> more');
  });
  it('escapes markup characters in plain text', () => {
    expect(toSlack('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
  });
  it('nests bold around a link', () => {
    expect(toSlack('**see [docs](https://d.test)**')).toBe('*see <https://d.test|docs>*');
  });
  it('leaves unmatched markers as text', () => {
    expect(toSlack('2 * 3 and **open')).toBe('2 * 3 and **open');
  });
  it('keeps code fences and does not convert inside them', () => {
    expect(toSlack('x\n```\n**no** <b>\n```\ny')).toBe('x\n```**no** &lt;b&gt;```\ny');
  });
});

describe('toSlack edge cases', () => {
  it('leaves an address with underscores alone', () => {
    expect(toSlack('see https://docs.test/_draft_/v2 now')).toBe('see https://docs.test/_draft_/v2 now');
  });
  it('keeps a one-line fence and escapes every line inside a fence', () => {
    expect(toSlack('```npm test```')).toBe('```npm test```');
    expect(toSlack('```\n> a\n< b\n```')).toBe('```&gt; a\n&lt; b```');
  });
});

describe('toTelegram', () => {
  it('converts to HTML tags and escapes text', () => {
    expect(toTelegram('**a** *b* ~~c~~ `x<y` [e](https://x.test/?a=1&b=2) 1 < 2')).toBe(
      '<b>a</b> <i>b</i> <s>c</s> <code>x&lt;y</code> <a href="https://x.test/?a=1&amp;b=2">e</a> 1 &lt; 2',
    );
  });
  it('converts headings, bullets, quotes and fences', () => {
    expect(toTelegram('# H\n- one\n> q1\n> q2\n```\ncode\n```')).toBe(
      '<b>H</b>\n• one\n<blockquote>q1\nq2</blockquote>\n<pre>code</pre>',
    );
  });
  it('escapes quotes in a link address', () => {
    expect(toTelegram('[a](https://x.test/"y)')).toBe('<a href="https://x.test/&quot;y">a</a>');
  });
});

describe('toDiscord', () => {
  it('returns the text as written', () => {
    expect(toDiscord('**a** [b](https://c.test)')).toBe('**a** [b](https://c.test)');
  });
});
