'use client';

import { useState } from 'react';
import {
  fitTable,
  MAX_COLUMNS,
  MAX_ROWS,
  parseTable,
  replaceAt,
  without,
  type Align,
  type TableBlock,
} from '../lib/email-blocks';
import { muted } from './DesignFields';

const ALIGNS: { value: Align; text: string }[] = [
  { value: 'left', text: 'Left' },
  { value: 'center', text: 'Centre' },
  { value: 'right', text: 'Right' },
];
const small = 'text-xs underline underline-offset-2';

function Toggles({ table, onChange }: { table: TableBlock; onChange: (t: TableBlock) => void }) {
  return (
    <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={table.header}
          onChange={(e) => onChange({ ...table, header: e.target.checked })}
        />
        First row is a heading
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={table.striped}
          onChange={(e) => onChange({ ...table, striped: e.target.checked })}
        />
        Shade every other row
      </label>
    </div>
  );
}

function Grid({ table, onChange }: { table: TableBlock; onChange: (t: TableBlock) => void }) {
  const setCell = (r: number, c: number, value: string) =>
    onChange({ ...table, rows: replaceAt(table.rows, r, replaceAt(table.rows[r]!, c, value)) });
  const removeColumn = (c: number) =>
    onChange({ ...table, aligns: without(table.aligns, c), rows: table.rows.map((row) => without(row, c)) });
  return (
    <div className="overflow-x-auto">
      <table className="text-sm border-separate" style={{ borderSpacing: 4 }}>
        <thead>
          <tr>
            {table.aligns.map((align, c) => (
              <th key={c} className="text-left font-normal">
                <select
                  className="field"
                  aria-label={`Column ${c + 1} alignment`}
                  value={align}
                  onChange={(e) => onChange({ ...table, aligns: replaceAt(table.aligns, c, e.target.value as Align) })}
                >
                  {ALIGNS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.text}
                    </option>
                  ))}
                </select>
                {table.aligns.length > 1 && (
                  <button
                    type="button"
                    className={small}
                    style={muted}
                    aria-label={`Remove column ${c + 1}`}
                    onClick={() => removeColumn(c)}
                  >
                    Remove
                  </button>
                )}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => (
                <td key={c}>
                  <input
                    className="field"
                    style={{ minWidth: 110, fontWeight: table.header && r === 0 ? 700 : undefined }}
                    maxLength={500}
                    aria-label={`Row ${r + 1}, column ${c + 1}`}
                    value={cell}
                    onChange={(e) => setCell(r, c, e.target.value)}
                  />
                </td>
              ))}
              <td>
                {table.rows.length > 1 && (
                  <button
                    type="button"
                    className={small}
                    style={muted}
                    aria-label={`Remove row ${r + 1}`}
                    onClick={() => onChange({ ...table, rows: without(table.rows, r) })}
                  >
                    ✕
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Importer({ onRows }: { onRows: (rows: string[][]) => string }) {
  const [pasted, setPasted] = useState('');
  const [note, setNote] = useState('');
  const use = (text: string) => {
    const rows = parseTable(text);
    if (rows.length === 0)
      return setNote('There was nothing to read. Paste cells from a spreadsheet, or choose a CSV file.');
    setNote(onRows(rows));
    setPasted('');
  };
  return (
    <div className="space-y-2">
      <label className="block text-sm">
        <span style={muted}>Paste cells from a spreadsheet</span>
        <textarea className="field" rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="btn btn-secondary" disabled={!pasted.trim()} onClick={() => use(pasted)}>
          Use the pasted cells
        </button>
        <label className="underline underline-offset-2 cursor-pointer" style={muted}>
          Or import a CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="Import a CSV file"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) use(await file.text());
            }}
          />
        </label>
      </div>
      {note && (
        <p className="text-sm" role="status" style={muted}>
          {note}
        </p>
      )}
    </div>
  );
}

/** A table of names: type into the cells, paste from a spreadsheet, or import a CSV file. */
export default function TableEditor({ table, onChange }: { table: TableBlock; onChange: (t: TableBlock) => void }) {
  const take = (rows: string[][]): string => {
    const fitted = fitTable(rows);
    const width = fitted.rows[0]?.length ?? 1;
    const aligns = Array.from({ length: width }, (_, c) => table.aligns[c] ?? 'left');
    onChange({ ...table, aligns, rows: fitted.rows });
    return fitted.note || `Filled in ${fitted.rows.length} rows.`;
  };
  return (
    <div className="space-y-3">
      <Toggles table={table} onChange={onChange} />
      <Grid table={table} onChange={onChange} />
      <div className="flex gap-4 text-sm">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={table.rows.length >= MAX_ROWS}
          onClick={() => onChange({ ...table, rows: [...table.rows, table.aligns.map(() => '')] })}
        >
          Add a row
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={table.aligns.length >= MAX_COLUMNS}
          onClick={() =>
            onChange({ ...table, aligns: [...table.aligns, 'left'], rows: table.rows.map((r) => [...r, '']) })
          }
        >
          Add a column
        </button>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer" style={muted}>
          Fill from a spreadsheet or CSV file
        </summary>
        <div className="pt-2">
          <Importer onRows={take} />
        </div>
      </details>
    </div>
  );
}
