import { describe, it, expect } from 'vitest';
import { sanitizeTelegramHtml, splitTelegramHtml, stripTelegramHtml } from '../lib/telegram-text.js';

describe('sanitizeTelegramHtml', () => {
  it('keeps the tags Telegram allows', () => {
    const html =
      '<b>a</b> <i>b</i> <u>c</u> <s>d</s> <code>e</code> <pre>f</pre> <a href="https://example.com/x">g</a>';
    expect(sanitizeTelegramHtml(html)).toBe(html);
  });

  it('turns a tag Telegram does not allow into visible text', () => {
    expect(sanitizeTelegramHtml('<div>hi</div>')).toBe('&lt;div&gt;hi&lt;/div&gt;');
    expect(sanitizeTelegramHtml('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
  });

  it('escapes a stray < and a bare &, and keeps an entity that is already there', () => {
    expect(sanitizeTelegramHtml('if a < b')).toBe('if a &lt; b');
    expect(sanitizeTelegramHtml('Tom & Jerry')).toBe('Tom &amp; Jerry');
    expect(sanitizeTelegramHtml('Tom &amp; Jerry &lt;3 &gt; &quot;')).toBe('Tom &amp; Jerry &lt;3 &gt; &quot;');
  });

  it('keeps only the text of a link that is not http, https or tg', () => {
    expect(sanitizeTelegramHtml('<a href="javascript:alert(1)">x</a>')).toBe('x');
    expect(sanitizeTelegramHtml('<a href="tg://user?id=1">x</a>')).toBe('<a href="tg://user?id=1">x</a>');
  });

  it('closes a tag that was left open and drops a closing tag that opens nothing', () => {
    expect(sanitizeTelegramHtml('<b>bold')).toBe('<b>bold</b>');
    expect(sanitizeTelegramHtml('plain</b>')).toBe('plain');
    expect(sanitizeTelegramHtml('<b><i>x</b></i>')).toBe('<b><i>x</i></b>');
  });
});

describe('splitTelegramHtml', () => {
  const balanced = (part: string) => {
    for (const tag of ['b', 'i', 'u', 's', 'code', 'pre']) {
      expect((part.match(new RegExp(`<${tag}>`, 'g')) ?? []).length).toBe(
        (part.match(new RegExp(`</${tag}>`, 'g')) ?? []).length,
      );
    }
  };

  it('returns a short message as one part', () => {
    expect(splitTelegramHtml('hello')).toEqual(['hello']);
  });

  it('splits on blank lines, keeps the order, and keeps every part within the limit', () => {
    const paragraphs = ['A'.repeat(3000), 'B'.repeat(3000), 'C'.repeat(3000)];
    const parts = splitTelegramHtml(paragraphs.join('\n\n'));
    expect(parts).toEqual(paragraphs);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(4000);
  });

  it('puts paragraphs together while they fit', () => {
    const parts = splitTelegramHtml(['a'.repeat(1500), 'b'.repeat(1500), 'c'.repeat(1500)].join('\n\n'));
    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe(`${'a'.repeat(1500)}\n\n${'b'.repeat(1500)}`);
  });

  it('splits a paragraph that is too long on a line, then on a space', () => {
    const words = Array.from({ length: 3000 }, (_, i) => `word${i}`);
    const parts = splitTelegramHtml(words.join(' '));
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(4000);
    expect(parts.join(' ').split(' ')).toEqual(words);
  });

  it('cuts a word with no space in it at the limit', () => {
    const parts = splitTelegramHtml('x'.repeat(9000));
    expect(parts.map((p) => p.length)).toEqual([4000, 4000, 1000]);
  });

  it('closes a tag at the end of a part and opens it again at the start of the next', () => {
    const html = `<b>${Array.from({ length: 2500 }, (_, i) => `w${i}`).join(' ')}</b>`;
    const parts = splitTelegramHtml(html);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.startsWith('<b>')).toBe(true);
      expect(part.endsWith('</b>')).toBe(true);
      expect(part.length).toBeLessThanOrEqual(4000);
      balanced(part);
    }
  });

  it('keeps a link whole across a split, with its address', () => {
    const html = `<a href="https://example.com/a?b=1">${'link '.repeat(1200)}</a>`;
    for (const part of splitTelegramHtml(html)) {
      expect(part.startsWith('<a href="https://example.com/a?b=1">')).toBe(true);
      expect(part.endsWith('</a>')).toBe(true);
    }
  });
});

describe('stripTelegramHtml', () => {
  it('removes the tags and turns entities back into characters', () => {
    expect(stripTelegramHtml('<b>Hi</b> a &lt; b &amp; c')).toBe('Hi a < b & c');
  });

  it('keeps the address of a link, so the plain text still shows where it goes', () => {
    expect(stripTelegramHtml('<a href="https://example.com/x">the page</a>')).toBe('the page (https://example.com/x)');
  });
});

describe('review fixes', () => {
  it('keeps the other tags Telegram allows', () => {
    const html = '<strong>a</strong> <em>b</em> <blockquote>c</blockquote> <tg-spoiler>d</tg-spoiler>';
    expect(sanitizeTelegramHtml(html)).toBe(html);
  });

  it('turns numeric entities into characters in the plain-text version', () => {
    expect(stripTelegramHtml('&#169; &#x2713; &#0;')).toBe('\u00a9 \u2713 &#0;');
  });

  it('does not cut between the two halves of an emoji', () => {
    const parts = splitTelegramHtml('\u{1F600}'.repeat(3000));
    for (const part of parts) expect(part).not.toMatch(/[\ud800-\udbff]$|^[\udc00-\udfff]/);
    expect(parts.join('')).toBe('\u{1F600}'.repeat(3000));
  });
});
