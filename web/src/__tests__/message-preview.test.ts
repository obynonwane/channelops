import { describe, it, expect } from 'vitest';
import { getPlatformWarnings, renderMarkdownPreview } from '../lib/message-preview';

describe('renderMarkdownPreview', () => {
  it('escapes HTML in plain text', () => {
    const html = renderMarkdownPreview('<img src=x onerror=alert(1)> & done');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('&amp; done');
  });

  it('escapes HTML inside fenced code and restores the block in place', () => {
    const html = renderMarkdownPreview('before\n```js\n<b>x</b>\n```\nafter');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('BLOCK');
    expect(html.indexOf('before')).toBeLessThan(html.indexOf('<pre'));
    expect(html.indexOf('<pre')).toBeLessThan(html.indexOf('after'));
  });

  it('renders bold, italic and links without keeping the Markdown marks', () => {
    const html = renderMarkdownPreview('**a** *b* [c](https://example.com)');
    expect(html).toContain('<strong>a</strong>');
    expect(html).toContain('<em>b</em>');
    expect(html).toContain('>c</a>');
  });
});

describe('getPlatformWarnings', () => {
  it('warns about links, bullets and underline, and says nothing for plain text', () => {
    expect(getPlatformWarnings('plain text')).toEqual([]);
    expect(getPlatformWarnings('[x](https://a.b)')).toHaveLength(1);
    expect(getPlatformWarnings('- one')).toHaveLength(1);
    expect(getPlatformWarnings('__u__')).toHaveLength(1);
  });
});
