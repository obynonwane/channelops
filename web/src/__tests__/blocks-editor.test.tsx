import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { useState } from 'react';
import BlocksEditor from '../components/BlocksEditor';
import { newBlock, type Block } from '../lib/email-blocks';

function Harness({ start = [], onChange }: { start?: Block[]; onChange?: (b: Block[]) => void }) {
  const [blocks, setBlocks] = useState<Block[]>(start);
  return (
    <BlocksEditor
      blocks={blocks}
      upload={vi.fn(async () => 'https://files.test/p.png')}
      onChange={(b) => {
        setBlocks(b);
        onChange?.(b);
      }}
    />
  );
}
function openAll() {
  for (let i = 0; i < 4; i += 1) screen.queryAllByRole('button', { name: /^Open / }).forEach((b) => fireEvent.click(b));
}
const add = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('the blocks editor', () => {
  it('says what an empty list means, then adds blocks in order', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    expect(screen.getByText(/just your message/i)).toBeTruthy();
    add('Text');
    add('Table');
    expect(seen.mock.calls.at(-1)![0].map((b: Block) => b.type)).toEqual(['text', 'table']);
    expect(screen.queryByText(/just your message/i)).toBeNull();
  });

  it('reorders and removes a block', () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('text'), newBlock('divider'), newBlock('spacer')]} onChange={seen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Space 3 up' }));
    expect(seen.mock.calls.at(-1)![0].map((b: Block) => b.type)).toEqual(['text', 'spacer', 'divider']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Text 1' }));
    expect(seen.mock.calls.at(-1)![0].map((b: Block) => b.type)).toEqual(['spacer', 'divider']);
  });

  it('does not let the first block move up or the last move down', () => {
    render(<Harness start={[newBlock('text'), newBlock('divider')]} />);
    expect((screen.getByRole('button', { name: 'Move Text 1 up' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Move Dividing line 2 down' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('names each block’s buttons so they can be told apart', () => {
    render(<Harness start={[newBlock('text'), newBlock('text')]} />);
    expect(screen.getByRole('button', { name: 'Move Text 2 up' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Text 1' })).toBeTruthy();
  });

  it('brings back a column that was dropped by switching to two columns and back', () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('columns')]} onChange={seen} />);
    openAll();
    const group = () => within(screen.getByRole('group', { name: 'How many columns' }));
    fireEvent.click(group().getByText('Three'));
    openAll();
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Text' })[2]!, { target: { value: 'Third' } });
    fireEvent.click(group().getByText('Two'));
    fireEvent.click(group().getByText('Three'));
    const cols = (seen.mock.calls.at(-1)![0] as Extract<Block, { type: 'columns' }>[])[0]!.columns;
    expect(cols[2]![0]).toMatchObject({ text: 'Third' });
  });

  it('lets the message be placed once only', () => {
    render(<Harness />);
    add('Your message');
    expect((screen.getAllByRole('button', { name: 'Your message' }).at(-1) as HTMLButtonElement).disabled).toBe(true);
  });

  it('edits a text block and a button block', () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('text'), newBlock('button')]} onChange={seen} />);
    openAll();
    fireEvent.change(screen.getByRole('textbox', { name: 'Text' }), { target: { value: 'Hello' } });
    fireEvent.change(screen.getByLabelText('Where it goes (a web address)'), { target: { value: ' https://x.test ' } });
    const last = seen.mock.calls.at(-1)![0] as Block[];
    expect(last[0]).toMatchObject({ type: 'text', text: 'Hello' });
    expect(last[1]).toMatchObject({ type: 'button', url: 'https://x.test' });
  });

  it('asks for a description of a picture unless it is only decoration', () => {
    render(<Harness start={[newBlock('image')]} />);
    openAll();
    expect(screen.getByLabelText(/Describe the picture/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('This picture is only decoration'));
    expect(screen.queryByLabelText(/Describe the picture/)).toBeNull();
  });

  it('uploads a picture into a picture block', async () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('image')]} onChange={seen} />);
    openAll();
    const file = new File([new Uint8Array(10)], 'p.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Choose a picture'), { target: { files: [file] } });
    await waitFor(() => expect(seen).toHaveBeenCalled());
    expect((seen.mock.calls.at(-1)![0] as Block[])[0]).toMatchObject({ url: 'https://files.test/p.png' });
  });

  it('puts blocks into each column, and switches between two and three columns', () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('columns')]} onChange={seen} />);
    openAll();
    fireEvent.click(within(screen.getByRole('group', { name: 'How many columns' })).getByText('Three'));
    let cols = (seen.mock.calls.at(-1)![0] as Extract<Block, { type: 'columns' }>[])[0]!.columns;
    expect(cols).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Button' })[0]!);
    cols = (seen.mock.calls.at(-1)![0] as Extract<Block, { type: 'columns' }>[])[0]!.columns;
    expect(cols[0]!.map((l) => l.type)).toEqual(['text', 'button']);
    fireEvent.click(within(screen.getByRole('group', { name: 'How many columns' })).getByText('Two'));
    expect((seen.mock.calls.at(-1)![0] as Extract<Block, { type: 'columns' }>[])[0]!.columns).toHaveLength(2);
  });

  it('shows a background colour field only when a colour is asked for', () => {
    render(<Harness start={[newBlock('text')]} />);
    openAll();
    const details = screen.getByText('Background, spacing and alignment');
    fireEvent.click(details);
    expect(screen.queryByLabelText('Background code')).toBeNull();
    fireEvent.click(screen.getByLabelText('Give it a background colour'));
    expect(screen.getByLabelText('Background code')).toBeTruthy();
  });

  it('explains that boxes sit side by side and lets an item in a box be removed but not moved', () => {
    const seen = vi.fn();
    render(<Harness start={[newBlock('columns')]} onChange={seen} />);
    openAll();
    expect(screen.getByText(/sits next to the others/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move Text 1 in box/ })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove Text 1' })[1]!);
    const cols = (seen.mock.calls.at(-1)![0] as Extract<Block, { type: 'columns' }>[])[0]!.columns;
    expect(cols[0]).toHaveLength(1);
    expect(cols[1]).toHaveLength(0);
  });
});
