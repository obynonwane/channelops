import { describe, expect, it } from 'vitest';
import {
  fitTable,
  move,
  newBlock,
  parseTable,
  replaceAt,
  without,
  ADDABLE,
  MAX_COLUMNS,
  MAX_ROWS,
} from '../lib/email-blocks';

describe('parseTable', () => {
  it('reads tabs from a spreadsheet and CSV with quotes, and pads short rows', () => {
    expect(parseTable('a\tb\nc\td\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseTable('n,note\r\n"A, B","said ""hi"""\r\nC')).toEqual([
      ['n', 'note'],
      ['A, B', 'said "hi"'],
      ['C', ''],
    ]);
    expect(parseTable('  \n')).toEqual([]);
  });

  it('reads a very long paste', () => {
    expect(parseTable(Array.from({ length: 150_000 }, () => 'a,b').join('\n'))).toHaveLength(150_000);
  });
});

describe('fitTable', () => {
  it('keeps a sheet within the limits and says what was left out', () => {
    const big = Array.from({ length: MAX_ROWS + 5 }, () => Array<string>(MAX_COLUMNS + 2).fill('x'));
    const out = fitTable(big);
    expect(out.rows).toHaveLength(MAX_ROWS);
    expect(out.rows[0]).toHaveLength(MAX_COLUMNS);
    expect(out.note).toBe('A table can hold up to 200 rows and up to 8 columns, so the rest was left out.');
    expect(fitTable([['a']]).note).toBe('');
  });
});

describe('the list helpers and new blocks', () => {
  it('moves, replaces and removes without changing the original', () => {
    const list = ['a', 'b', 'c'];
    expect(move(list, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(move(list, 0, -1)).toBe(list);
    expect(replaceAt(list, 1, 'x')).toEqual(['a', 'x', 'c']);
    expect(without(list, 2)).toEqual(['a', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('makes every kind of block with a style the api accepts', () => {
    for (const type of ADDABLE) expect(newBlock(type).type).toBe(type);
    expect(newBlock('table')).toMatchObject({ header: true, striped: false, aligns: ['left', 'left'] });
    expect(newBlock('columns')).toMatchObject({ columns: [[{ type: 'text' }], [{ type: 'text' }]] });
  });
});
