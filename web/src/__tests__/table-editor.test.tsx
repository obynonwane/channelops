import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import TableEditor from '../components/TableEditor';
import { newBlock, type TableBlock } from '../lib/email-blocks';

function Harness({ onChange }: { onChange: (t: TableBlock) => void }) {
  const [table, setTable] = useState(newBlock('table') as TableBlock);
  return (
    <TableEditor
      table={table}
      onChange={(t) => {
        setTable(t);
        onChange(t);
      }}
    />
  );
}
const latest = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as TableBlock;

describe('the table editor', () => {
  it('types into a cell, adds and removes a row and a column, and sets alignment', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    fireEvent.change(screen.getByLabelText('Row 1, column 2'), { target: { value: 'Score' } });
    expect(latest(seen).rows[0]).toEqual(['', 'Score']);
    fireEvent.click(screen.getByText('Add a row'));
    expect(latest(seen).rows).toHaveLength(3);
    fireEvent.click(screen.getByText('Add a column'));
    expect(latest(seen).aligns).toHaveLength(3);
    expect(latest(seen).rows.every((r) => r.length === 3)).toBe(true);
    fireEvent.change(screen.getByLabelText('Column 3 alignment'), { target: { value: 'right' } });
    expect(latest(seen).aligns[2]).toBe('right');
    fireEvent.click(screen.getByRole('button', { name: 'Remove column 3' }));
    expect(latest(seen).aligns).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remove row 3' }));
    expect(latest(seen).rows).toHaveLength(2);
  });

  it('keeps one row and one column at least', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove row 2' }));
    expect(screen.queryByRole('button', { name: /Remove row/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove column 2' }));
    expect(screen.queryByRole('button', { name: /Remove column/ })).toBeNull();
  });

  it('turns the heading row and the shading on and off', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    fireEvent.click(screen.getByLabelText('First row is a heading'));
    expect(latest(seen).header).toBe(false);
    fireEvent.click(screen.getByLabelText('Shade every other row'));
    expect(latest(seen).striped).toBe(true);
  });

  it('fills the table from cells pasted from a spreadsheet', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    fireEvent.change(screen.getByLabelText('Paste cells from a spreadsheet'), {
      target: { value: 'Name\tScore\tTeam\nAda\t9\tA' },
    });
    fireEvent.click(screen.getByText('Use the pasted cells'));
    expect(latest(seen).rows).toEqual([
      ['Name', 'Score', 'Team'],
      ['Ada', '9', 'A'],
    ]);
    expect(latest(seen).aligns).toHaveLength(3);
    expect(screen.getByRole('status').textContent).toBe('Filled in 2 rows.');
  });

  it('says so when pasted cells are cut to the limits', () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    const wide = Array.from({ length: 3 }, () => Array<string>(10).fill('x').join(',')).join('\n');
    fireEvent.change(screen.getByLabelText('Paste cells from a spreadsheet'), { target: { value: wide } });
    fireEvent.click(screen.getByText('Use the pasted cells'));
    expect(latest(seen).aligns).toHaveLength(8);
    expect(screen.getByRole('status').textContent).toContain('up to 8 columns');
  });

  it('reads a CSV file, and says when there is nothing to read', async () => {
    const seen = vi.fn();
    render(<Harness onChange={seen} />);
    const file = new File(['Name,Score\nBo,7'], 't.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText('Import a CSV file'), { target: { files: [file] } });
    await waitFor(() =>
      expect(latest(seen).rows).toEqual([
        ['Name', 'Score'],
        ['Bo', '7'],
      ]),
    );
    fireEvent.change(screen.getByLabelText('Import a CSV file'), {
      target: { files: [new File(['  '], 'e.csv', { type: 'text/csv' })] },
    });
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/nothing to read/i));
  });
});
