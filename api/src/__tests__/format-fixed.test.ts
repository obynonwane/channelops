import { describe, it, expect } from 'vitest';
import { formatFixed } from '../services/format-fixed.js';
import type { Platform } from '../types/index.js';

const text = (platform: Platform, source: string) => formatFixed(source, platform, 'T').text;

const RICH = [
  '# Upgrade',
  'Please **confirm** the _v2_ upgrade, ~~not v1~~.',
  '- first',
  '* second',
  'See [the guide](https://example.com/guide) and `npm i`.',
].join('\n');

describe('formatFixed', () => {
  it('Slack gets mrkdwn', () => {
    expect(text('slack', RICH)).toBe(
      [
        '*Upgrade*',
        'Please *confirm* the _v2_ upgrade, ~not v1~.',
        '• first',
        '• second',
        'See <https://example.com/guide|the guide> and `npm i`.',
      ].join('\n'),
    );
  });

  it('Telegram gets HTML and escapes what HTML would misread', () => {
    expect(text('telegram', RICH)).toBe(
      [
        '<b>Upgrade</b>',
        'Please <b>confirm</b> the <i>v2</i> upgrade, <s>not v1</s>.',
        '• first',
        '• second',
        'See <a href="https://example.com/guide">the guide</a> and <code>npm i</code>.',
      ].join('\n'),
    );
    expect(text('telegram', 'a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
    expect(text('telegram', '`a<b`')).toBe('<code>a&lt;b</code>');
  });

  it('Google Chat gets its own bold, italic, strike and links', () => {
    expect(text('google_chat', 'A **b** _c_ ~~d~~ [e](https://x.io)')).toBe('A *b* _c_ ~d~ <https://x.io|e>');
  });

  it('WhatsApp gets its syntax and links as label (address)', () => {
    expect(text('whatsapp', 'A **b** _c_ ~~d~~ `e` [f](https://x.io)')).toBe('A *b* _c_ ~d~ ```e``` f (https://x.io)');
  });

  it.each(['email', 'sms', 'line', 'viber'] as const)('%s gets plain text with the links kept', (platform) => {
    expect(text(platform, RICH)).toBe(
      [
        'UPGRADE',
        'Please confirm the v2 upgrade, not v1.',
        '- first',
        '- second',
        'See the guide (https://example.com/guide) and npm i.',
      ].join('\n'),
    );
  });

  it.each(['discord', 'teams', 'mattermost', 'rocketchat'] as const)('%s keeps the Markdown as written', (platform) => {
    expect(text(platform, RICH)).toBe(RICH);
  });

  it('keeps code blocks as they are, with no formatting inside', () => {
    const source = 'Run:\n```sh\necho **hi** <x>\n```\nDone.';
    expect(text('slack', source)).toBe('Run:\n```\necho **hi** &lt;x&gt;\n```\nDone.');
    expect(text('telegram', source)).toBe('Run:\n<pre>echo **hi** &lt;x&gt;</pre>\nDone.');
  });

  it('does not repeat a link whose label is its address', () => {
    expect(text('email', '[https://x.io](https://x.io)')).toBe('https://x.io');
  });

  it('leaves text with no formatting unchanged where the platform needs no escaping', () => {
    const plain = 'Meeting at 10:00.\n\n1. Bring the report\n2. Sign in';
    for (const platform of ['slack', 'whatsapp', 'email', 'sms', 'google_chat'] as const) {
      expect(text(platform, plain)).toBe(plain);
    }
  });

  it('keeps snake_case words and multiplication signs out of italics', () => {
    expect(text('slack', 'use my_var_name and 2*3*4')).toBe('use my_var_name and 2*3*4');
  });

  it('returns the title and the same text in the payload', () => {
    expect(formatFixed('Hi', 'slack', 'Title')).toEqual({
      platform: 'slack',
      text: 'Hi',
      payload: { title: 'Title', text: 'Hi' },
    });
  });

  it('formats an empty message to an empty message', () => {
    expect(text('telegram', '')).toBe('');
  });

  it('keeps bold inside a heading from garbling the line', () => {
    expect(text('slack', '# **Big** news')).toBe('*Big news*');
    expect(text('telegram', '# **Big** news')).toBe('<b>Big news</b>');
    expect(text('email', '# **Big** news')).toBe('BIG NEWS');
  });

  it('treats a one-line triple-backtick span as code', () => {
    expect(text('telegram', 'Run ```npm i``` now')).toBe('Run <code>npm i</code> now');
    expect(text('slack', 'Run ```npm i``` now')).toBe('Run `npm i` now');
  });

  it('keeps the indentation of nested lists', () => {
    expect(text('slack', '- a\n  - b\n  - c')).toBe('• a\n  • b\n  • c');
  });

  it('keeps a quote a quote on Slack and a plain greater-than sign elsewhere', () => {
    expect(text('slack', '> Important')).toBe('> Important');
    expect(text('slack', 'a > b')).toBe('a &gt; b');
    expect(text('telegram', '> Important')).toBe('&gt; Important');
  });

  it('does not italicise the middle of a bare address', () => {
    expect(text('slack', 'See https://x.io/_docs_/start now')).toBe('See https://x.io/_docs_/start now');
    expect(text('telegram', 'See https://x.io/*a*/b')).toBe('See https://x.io/*a*/b');
  });
});
