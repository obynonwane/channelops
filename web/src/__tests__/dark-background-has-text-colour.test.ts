/**
 * An element given a dark slate background must also set its own text colour. Without one the text inherits the page's
 * dark ink and cannot be read, as the word "bot" did in the Telegram bot-name step.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

const CLASS_STRING = /className="([^"]*)"/g;
const DARK_BACKGROUND = /(^|\s)bg-slate-(800|900)(\s|$)/;
const HAS_TEXT_COLOUR = /(^|\s)text-(slate|white|gray|zinc|neutral)-?\d*(\s|$)|(^|\s)text-\[/;

describe('dark slate backgrounds', () => {
  it('always come with a text colour', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(CLASS_STRING)) {
        const classes = match[1] ?? '';
        if (DARK_BACKGROUND.test(classes) && !HAS_TEXT_COLOUR.test(classes)) {
          const line = text.slice(0, match.index).split('\n').length;
          offenders.push(`${file.slice(SRC.length + 1)}:${line}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
