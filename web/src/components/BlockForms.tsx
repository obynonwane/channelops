'use client';

import type { ReactNode } from 'react';
import type { Align, Block, BlockStyle, ImageBlock, LeafBlock } from '../lib/email-blocks';
import { ColourField, PICTURES, Segmented, muted } from './DesignFields';
import LookPictureField from './LookPictureField';
import TableEditor from './TableEditor';

type Upload = (file: File) => Promise<string>;
type Styled = BlockStyle & { type: Block['type'] };

const PADDINGS: { value: BlockStyle['padding']; text: string }[] = [
  { value: 'none', text: 'None' },
  { value: 'small', text: 'Small' },
  { value: 'medium', text: 'Medium' },
  { value: 'large', text: 'Large' },
];
const ALIGNS: { value: Align; text: string }[] = [
  { value: 'left', text: 'Left' },
  { value: 'center', text: 'Centre' },
  { value: 'right', text: 'Right' },
];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span style={muted}>{label}</span>
      {children}
    </label>
  );
}

/** Background, spacing and alignment, the same for every block that has them. */
export function StyleFields<B extends Styled>({ block, onChange }: { block: B; onChange: (b: B) => void }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer" style={muted}>
        Background, spacing and alignment
      </summary>
      <div className="space-y-3 pt-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={block.background !== null}
            onChange={(e) => onChange({ ...block, background: e.target.checked ? '#F1ECE3' : null })}
          />
          Give it a background colour
        </label>
        {block.background !== null && (
          <ColourField
            label="Background"
            value={block.background}
            onChange={(v) => onChange({ ...block, background: v })}
          />
        )}
        <div className="space-y-1">
          <span style={muted}>Space around it</span>
          <div>
            <Segmented
              label="Space around it"
              value={block.padding}
              options={PADDINGS}
              onPick={(v) => onChange({ ...block, padding: v })}
            />
          </div>
        </div>
        <div className="space-y-1">
          <span style={muted}>Line up</span>
          <div>
            <Segmented
              label="Line up"
              value={block.align}
              options={ALIGNS}
              onPick={(v) => onChange({ ...block, align: v })}
            />
          </div>
        </div>
      </div>
    </details>
  );
}

function ImageForm({
  block,
  onChange,
  upload,
}: {
  block: ImageBlock;
  onChange: (b: ImageBlock) => void;
  upload: Upload;
}) {
  return (
    <div className="space-y-3">
      <LookPictureField
        value={block.url}
        onChange={(url) => onChange({ ...block, url })}
        upload={upload}
        rules={PICTURES}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={block.decorative}
          onChange={(e) => onChange({ ...block, decorative: e.target.checked })}
        />
        This picture is only decoration
      </label>
      {!block.decorative && (
        <Field label="Describe the picture, for people who cannot see it">
          <input
            className="field"
            maxLength={200}
            value={block.alt}
            onChange={(e) => onChange({ ...block, alt: e.target.value })}
          />
        </Field>
      )}
      <Field label="Link the picture to a web address (optional)">
        <input
          className="field"
          maxLength={2000}
          placeholder="https://"
          value={block.link ?? ''}
          onChange={(e) => onChange({ ...block, link: e.target.value.trim() || null })}
        />
      </Field>
      <div className="space-y-1 text-sm">
        <span style={muted}>Size</span>
        <div>
          <Segmented
            label="Picture size"
            value={block.width}
            options={[
              { value: 'small', text: 'Small' },
              { value: 'medium', text: 'Medium' },
              { value: 'full', text: 'Full width' },
            ]}
            onPick={(width) => onChange({ ...block, width })}
          />
        </div>
      </div>
    </div>
  );
}

/** The fields of one text, picture or button block. */
export function LeafForm({
  block,
  onChange,
  upload,
  plain = false,
}: {
  block: LeafBlock;
  onChange: (b: LeafBlock) => void;
  upload: Upload;
  /** Inside a column: no background, spacing or alignment fields, which the column holds itself. */
  plain?: boolean;
}) {
  return (
    <div className="space-y-3">
      {block.type === 'text' && (
        <Field label="Text">
          <textarea
            className="field"
            rows={4}
            maxLength={5000}
            value={block.text}
            onChange={(e) => onChange({ ...block, text: e.target.value })}
          />
        </Field>
      )}
      {block.type === 'button' && (
        <>
          <Field label="What the button says">
            <input
              className="field"
              maxLength={80}
              value={block.label}
              onChange={(e) => onChange({ ...block, label: e.target.value })}
            />
          </Field>
          <Field label="Where it goes (a web address)">
            <input
              className="field"
              maxLength={2000}
              placeholder="https://"
              value={block.url}
              onChange={(e) => onChange({ ...block, url: e.target.value.trim() })}
            />
          </Field>
        </>
      )}
      {block.type === 'image' && <ImageForm block={block} onChange={onChange} upload={upload} />}
      {!plain && <StyleFields block={block} onChange={onChange} />}
    </div>
  );
}

/** The fields of any block except columns, which hold blocks of their own. */
export function SimpleForm({
  block,
  onChange,
  upload,
}: {
  block: Exclude<Block, { type: 'columns' }>;
  onChange: (b: Block) => void;
  upload: Upload;
}) {
  if (block.type === 'text' || block.type === 'image' || block.type === 'button')
    return <LeafForm block={block} onChange={onChange} upload={upload} />;
  if (block.type === 'table')
    return (
      <div className="space-y-3">
        <TableEditor table={block} onChange={onChange} />
        <StyleFields block={block} onChange={onChange} />
      </div>
    );
  if (block.type === 'spacer')
    return (
      <Segmented
        label="Size of the space"
        value={block.size}
        options={[
          { value: 'small', text: 'Small' },
          { value: 'medium', text: 'Medium' },
          { value: 'large', text: 'Large' },
        ]}
        onPick={(size) => onChange({ ...block, size })}
      />
    );
  return (
    <div className="space-y-3">
      {block.type === 'message' && (
        <p className="text-sm" style={muted}>
          The title and message you write for each announcement appear here.
        </p>
      )}
      <StyleFields block={block} onChange={onChange} />
    </div>
  );
}
