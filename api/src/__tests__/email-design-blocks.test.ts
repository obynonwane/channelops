import { describe, expect, it } from 'vitest';
import { renderEmail, MAX_BYTES, type RenderInput } from '../services/email-design/render.js';
import {
  blocksAsText,
  blocksSchema,
  parseTable,
  tableAsText,
  MAX_TABLE_ROWS,
  type Block,
} from '../services/email-design/blocks.js';
import { defaultDesign, designContentSchema, imageAddressesOf } from '../services/email-design/schema.js';

const blocks = (list: unknown[]): Block[] => blocksSchema.parse(list);
const table = (rows: string[][], over: Record<string, unknown> = {}) => ({
  type: 'table',
  aligns: rows[0]!.map(() => 'left'),
  rows,
  ...over,
});
const input = (list: Block[], over: Partial<RenderInput> = {}): RenderInput => ({
  design: { ...defaultDesign(), blocks: list },
  signature: '',
  subject: 'Weekly update',
  bodyText: 'Hello partners.',
  orgName: 'Acme',
  ack: false,
  ...over,
});

describe('blocks in the schema', () => {
  it('fills in the style, and leaves an old design without blocks valid', () => {
    const [b] = blocks([{ type: 'text', text: 'Hi' }]);
    expect(b).toMatchObject({ padding: 'medium', align: 'left', background: null });
    const old = { ...defaultDesign() } as Record<string, unknown>;
    delete old['blocks'];
    expect(designContentSchema.parse(old).blocks).toEqual([]);
  });

  it('refuses a second message, too many blocks, and a ragged table, in words', () => {
    expect(blocksSchema.safeParse([{ type: 'message' }, { type: 'message' }]).success).toBe(false);
    expect(blocksSchema.safeParse(Array.from({ length: 51 }, () => ({ type: 'divider' }))).success).toBe(false);
    const ragged = blocksSchema.safeParse([{ ...table([['a', 'b']]), rows: [['a', 'b'], ['c']] }]);
    expect(ragged.success).toBe(false);
    expect(JSON.stringify(ragged)).toContain('same number of columns');
  });

  it('refuses a table over 8 columns or 200 rows, and a link that is not http or https', () => {
    expect(blocksSchema.safeParse([table([Array(9).fill('x')])]).success).toBe(false);
    expect(blocksSchema.safeParse([table(Array.from({ length: MAX_TABLE_ROWS + 1 }, () => ['x']))]).success).toBe(
      false,
    );
    expect(blocksSchema.safeParse([{ type: 'button', label: 'Go', url: 'javascript:alert(1)' }]).success).toBe(false);
    expect(
      blocksSchema.safeParse([{ type: 'image', url: 'https://f.test/a.png', alt: '', link: 'ftp://x' }]).success,
    ).toBe(false);
  });

  it('counts the pictures inside columns when it lists a design’s pictures', () => {
    const design = {
      ...defaultDesign(),
      blocks: blocks([
        { type: 'image', url: 'https://f.test/a.png', alt: 'A' },
        {
          type: 'columns',
          columns: [[{ type: 'image', url: 'https://f.test/b.png', alt: 'B' }], [{ type: 'text', text: 'x' }]],
        },
      ]),
    };
    expect(imageAddressesOf(design)).toEqual(['https://f.test/a.png', 'https://f.test/b.png']);
  });
});

describe('rendering blocks', () => {
  it('puts the message first when the blocks leave it out, and where the block sits when they do not', async () => {
    const first = await renderEmail(input(blocks([{ type: 'text', text: 'After the message' }])));
    expect(first.html.indexOf('Hello partners.')).toBeLessThan(first.html.indexOf('After the message'));
    const placed = await renderEmail(input(blocks([{ type: 'text', text: 'Before' }, { type: 'message' }])));
    expect(placed.html.indexOf('Before')).toBeLessThan(placed.html.indexOf('Hello partners.'));
  });

  it('escapes text and cell content, and links web addresses in a cell', async () => {
    const out = await renderEmail(
      input(
        blocks([
          { type: 'text', text: '<script>alert(1)</script>' },
          table([['Name'], ['<b>x</b> https://a.test/p?q=1&r=2']]),
        ]),
      ),
    );
    expect(out.html).not.toContain('<script>');
    expect(out.html).not.toContain('<b>x</b>');
    expect(out.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(out.html).toContain('href="https://a.test/p?q=1&amp;r=2"');
  });

  it('draws a table with a header row, alignment and stripes', async () => {
    const t = table(
      [
        ['Name', 'Score'],
        ['Ada', '9'],
        ['Bo', '7'],
        ['Cy', '5'],
      ],
      { aligns: ['left', 'right'], striped: true },
    );
    const { html } = await renderEmail(input(blocks([t])));
    expect(html).toContain('<th');
    expect(html).toContain('align="right"');
    expect(html).toContain('bgcolor="#');
    const noHeader = await renderEmail(input(blocks([{ ...t, header: false }])));
    expect(noHeader.html).not.toContain('<th');
  });

  it('lets a table of more than 4 columns scroll sideways and keeps a small one full width', async () => {
    const wide = await renderEmail(input(blocks([table([Array(5).fill('a')])])));
    expect(wide.html).toContain('min-width:520px');
    const narrow = await renderEmail(input(blocks([table([Array(4).fill('a')])])));
    expect(narrow.html).not.toContain('min-width:520px');
  });

  it('draws images with their alt text (empty when decorative), buttons, dividers, spacers and columns', async () => {
    const { html } = await renderEmail(
      input(
        blocks([
          { type: 'image', url: 'https://f.test/a.png', alt: 'The team', link: 'https://example.com' },
          { type: 'image', url: 'https://f.test/b.png', alt: 'ignored', decorative: true },
          { type: 'button', label: 'Read more', url: 'https://example.com/more' },
          { type: 'divider' },
          { type: 'spacer' },
          { type: 'columns', columns: [[{ type: 'text', text: 'Left' }], [{ type: 'text', text: 'Right' }]] },
        ]),
      ),
    );
    expect(html).toContain('alt="The team"');
    expect(html).toContain('alt=""');
    expect(html).not.toContain('ignored');
    expect(html).toContain('Read more');
    expect(html).toContain('Left');
    expect(html).toContain('Right');
  });

  it('keeps the confirmation button and the sign-off after the blocks', async () => {
    const { html } = await renderEmail(
      input(blocks([{ type: 'text', text: 'Middle' }]), { ack: true, signature: 'Ada' }),
    );
    expect(html.indexOf('Middle')).toBeLessThan(html.indexOf('Confirm you'));
    expect(html.indexOf('Confirm you')).toBeLessThan(html.lastIndexOf('Ada'));
  });

  it('sends a 200-row table of three short columns with a size warning, and refuses one that is too large', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => ['Partner ' + i, 'https://example.com/partners/' + i, 'Active']);
    const full = await renderEmail(input(blocks([table(rows, { striped: true })]), { ack: true }));
    expect(full.tooLarge).toBe(false);
    expect(full.warnings.length).toBe(1);
    const long = rows.map((r) => r.map((cell) => cell + ' with a longer description of what the partner did'));
    expect((await renderEmail(input(blocks([table(long)])))).tooLarge).toBe(true);
    expect((await renderEmail(input(blocks([table(rows.slice(0, 5))])))).warnings).toEqual([]);
  });
});

describe('plain text', () => {
  it('lines up a table and gives the plain-text email every block', async () => {
    const t = table(
      [
        ['Name', 'Score'],
        ['Ada', '9'],
        ['Bo', '10'],
      ],
      { aligns: ['left', 'right'] },
    );
    expect(tableAsText(blocks([t])[0] as never)).toBe('Name  Score\n----  -----\nAda       9\nBo       10');
    const out = await renderEmail(
      input(
        blocks([
          t,
          { type: 'image', url: 'https://f.test/a.png', alt: 'The team' },
          { type: 'button', label: 'Go', url: 'https://x.test' },
        ]),
      ),
    );
    expect(out.text).toContain('Hello partners.');
    expect(out.text).toContain('Ada');
    expect(out.text).toContain('The team https://f.test/a.png');
    expect(out.text).toContain('Go: https://x.test');
  });

  it('puts the message where its block sits', () => {
    expect(blocksAsText(blocks([{ type: 'text', text: 'First' }, { type: 'message' }]), 'Msg')).toBe('First\n\nMsg');
  });
});

describe('parseTable', () => {
  it('reads cells pasted from a spreadsheet (tabs)', () => {
    expect(parseTable('Name\tScore\nAda\t9\nBo\t7\n')).toEqual([
      ['Name', 'Score'],
      ['Ada', '9'],
      ['Bo', '7'],
    ]);
  });

  it('reads a CSV file with quotes, commas inside quotes, doubled quotes and Windows line ends', () => {
    expect(parseTable('Name,Note\r\n"Ada, Jr.","said ""hi"""\r\nBo,')).toEqual([
      ['Name', 'Note'],
      ['Ada, Jr.', 'said "hi"'],
      ['Bo', ''],
    ]);
  });

  it('pads short rows and returns nothing for empty input', () => {
    expect(parseTable('a,b,c\nd')).toEqual([
      ['a', 'b', 'c'],
      ['d', '', ''],
    ]);
    expect(parseTable('  \n')).toEqual([]);
  });
});
