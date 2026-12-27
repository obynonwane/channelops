import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillFields, findFields, type FieldSources, type FillContext } from '../lib/merge-fields.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

interface Case {
  name: string;
  text: string;
  platform: string;
  sources: FieldSources;
  receiver: FillContext['receiver'];
  legacy: Record<string, string>;
  spaceFields: string[];
  expected: string;
}

const CASES = JSON.parse(
  readFileSync(resolve(__dirname, '../../../tools/fixtures/merge-field-cases.json'), 'utf8'),
) as Case[];

describe('fillFields: the shared cases', () => {
  for (const c of CASES) {
    it(c.name, () => {
      const out = fillFields(c.text, {
        sources: c.sources,
        receiver: c.receiver,
        platform: c.platform,
        legacy: c.legacy,
        spaceFields: new Set(c.spaceFields),
      });
      expect(out).toBe(c.expected);
    });
  }
});

describe('fillFields', () => {
  const base: FillContext = {
    sources: { n: { source: 'message_value', value: 'x'.repeat(1500) } },
    receiver: { name: 'Ada', fields: {} },
    platform: 'email',
    legacy: {},
    spaceFields: new Set(),
  };

  it('cuts a value at 1000 characters', () => {
    expect(fillFields('{{n}}', base)).toHaveLength(1000);
  });
});

describe('findFields', () => {
  it('lists each name once, lower case, in order of first use, with its fallback', () => {
    expect(findFields('Hi {{First_Name|there}}, {{tier}} {{ tier }} {{first_name}}')).toEqual([
      { name: 'first_name', fallback: 'there' },
      { name: 'tier', fallback: null },
    ]);
  });

  it('finds nothing in a message with no field', () => {
    expect(findFields('no braces {{ }} { x }')).toEqual([]);
  });
});
