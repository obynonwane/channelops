'use client';

import { useState } from 'react';
import { addTags, MAX_TAGS } from '../lib/tags';

type Suggestion = { tag: string; count: number };

/** Tags as chips. Type a tag and press Enter, comma or semicolon; tags already used in the Space are offered. */
export function TagsField({
  value,
  onChange,
  suggestions,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: Suggestion[];
}) {
  const [text, setText] = useState('');
  const typed = text.trim().toLowerCase();
  const offered = suggestions
    .filter((s) => !value.some((t) => t.toLowerCase() === s.tag.toLowerCase()))
    .filter((s) => !typed || s.tag.toLowerCase().includes(typed))
    .slice(0, 8);

  function commit() {
    if (text.trim()) onChange(addTags(value, text));
    setText('');
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          padding: '6px 8px',
          borderRadius: 7,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
        }}
      >
        {value.map((tag) => (
          <span
            key={tag}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 8px',
              borderRadius: 999,
              fontSize: 12,
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
            }}
          >
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter((t) => t !== tag))}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, lineHeight: 1 }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          aria-label="Add a tag"
          value={text}
          disabled={value.length >= MAX_TAGS}
          placeholder={value.length === 0 ? 'validators, west-coast' : ''}
          onChange={(e) => {
            const next = e.target.value;
            if (/[;,]$/.test(next)) {
              onChange(addTags(value, next));
              setText('');
            } else setText(next);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
          }}
          onBlur={commit}
          style={{
            flex: 1,
            minWidth: 100,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: 'var(--color-text)',
            fontSize: 14,
          }}
        />
      </div>
      {offered.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Already used:</span>
          {offered.map((s) => (
            <button
              key={s.tag}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(addTags(value, s.tag));
                setText('');
              }}
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 12,
                cursor: 'pointer',
                background: 'none',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-secondary)',
              }}
            >
              {s.tag}
            </button>
          ))}
        </div>
      )}
      <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
        Up to {MAX_TAGS} tags. Press Enter or type a comma after each one.
      </p>
    </div>
  );
}
