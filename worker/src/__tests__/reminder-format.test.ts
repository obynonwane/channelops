import { describe, it, expect } from 'vitest';
import { formatReminderText } from '../lib/reminder-format.js';

const SOURCE = 'Please **confirm** the *weekly* report ~~today~~ at [the portal](https://example.com/p?a=1&b=2).';

describe('formatReminderText', () => {
  it('turns Markdown into Slack formatting', () => {
    expect(formatReminderText('slack', SOURCE)).toBe(
      'Please *confirm* the _weekly_ report ~today~ at <https://example.com/p?a=1&amp;b=2|the portal>.',
    );
  });

  it('turns Markdown into Telegram HTML', () => {
    expect(formatReminderText('telegram', SOURCE)).toBe(
      'Please <b>confirm</b> the <i>weekly</i> report <s>today</s> at <a href="https://example.com/p?a=1&amp;b=2">the portal</a>.',
    );
  });

  it('leaves Discord, which reads Markdown, as written', () => {
    expect(formatReminderText('discord', SOURCE)).toBe(SOURCE);
  });

  it('makes headings bold and bullets dots', () => {
    expect(formatReminderText('slack', '# Deadline\n- one\n* two')).toBe('*Deadline*\n• one\n• two');
    expect(formatReminderText('telegram', '## Deadline\n- one')).toBe('<b>Deadline</b>\n• one');
  });

  it('keeps code exactly as typed and does not format inside it', () => {
    expect(formatReminderText('slack', 'Run `a **b** <c>` now')).toBe('Run `a **b** &lt;c&gt;` now');
    expect(formatReminderText('telegram', 'Run `x*y*z`')).toBe('Run <code>x*y*z</code>');
  });

  it('escapes characters the platform would read as markup', () => {
    expect(formatReminderText('slack', 'a <b> & c')).toBe('a &lt;b&gt; &amp; c');
    expect(formatReminderText('telegram', '<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
  });

  it('does not treat a snake_case word or a lone asterisk as formatting', () => {
    expect(formatReminderText('slack', 'use my_file_name and 2 * 3')).toBe('use my_file_name and 2 * 3');
  });

  it('refuses a link that is not http or https', () => {
    expect(formatReminderText('slack', '[x](javascript:alert(1))')).toBe('[x](javascript:alert(1))');
  });

  it('keeps a blank line before a list and leaves fenced code alone', () => {
    expect(formatReminderText('slack', 'Do:\n\n- one\n- two')).toBe('Do:\n\n• one\n• two');
    expect(formatReminderText('slack', 'Run:\n```\n* x **y**\n```')).toBe('Run:\n```\n* x **y**\n```');
    expect(formatReminderText('telegram', '```\na < b\n```')).toBe('<pre>a &lt; b</pre>');
  });
});
