'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  zh: 'Chinese',
  ja: 'Japanese',
  ar: 'Arabic',
  ru: 'Russian',
  hi: 'Hindi',
  it: 'Italian',
  ko: 'Korean',
  nl: 'Dutch',
  pl: 'Polish',
  tr: 'Turkish',
};

type Variant = { language: string; source: string; translatedBy: string };

export default function AnnouncementLanguagesPage() {
  const { id } = useParams<{ id: string }>();
  const [variants, setVariants] = useState<Variant[]>([]);
  const [targetLang, setTargetLang] = useState('es');
  const [translating, setTranslating] = useState(false);
  const [editingLang, setEditingLang] = useState<string | null>(null);
  const [editSource, setEditSource] = useState('');

  useEffect(() => {
    fetch(`/api/announcements/${id}/lang-variants`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d: { variants: Variant[] }) => setVariants(d.variants ?? []));
  }, [id]);

  async function translate() {
    setTranslating(true);
    try {
      const r = await fetch(`/api/announcements/${id}/lang-variants/translate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLanguage: targetLang }),
      });
      const d = (await r.json()) as { variant: Variant };
      setVariants((prev) => [...prev.filter((v) => v.language !== d.variant.language), d.variant]);
    } finally {
      setTranslating(false);
    }
  }

  async function saveEdit(language: string) {
    await fetch(`/api/announcements/${id}/lang-variants`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, source: editSource }),
    });
    setVariants((prev) => {
      const exists = prev.find((v) => v.language === language);
      if (exists) return prev.map((v) => (v.language === language ? { ...v, source: editSource } : v));
      return [...prev, { language, source: editSource, translatedBy: 'manual' }];
    });
    setEditingLang(null);
  }

  async function deleteVariant(language: string) {
    await fetch(`/api/announcements/${id}/lang-variants/${language}`, { method: 'DELETE', credentials: 'include' });
    setVariants((prev) => prev.filter((v) => v.language !== language));
  }

  return (
    <div style={{ padding: '24px', maxWidth: '720px' }}>
      <h2 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px' }}>Language variants</h2>
      <p style={{ color: '#6B7280', fontSize: '14px', marginBottom: '24px' }}>
        Partners receive the variant matching their preferred language. Falls back to the base announcement if no
        variant exists.
      </p>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <select
          value={targetLang}
          onChange={(e) => setTargetLang(e.target.value)}
          style={{ border: '1px solid #E5E7EB', borderRadius: '6px', padding: '8px 12px', fontSize: '14px' }}
        >
          {Object.entries(LANGUAGE_NAMES)
            .filter(([code]) => code !== 'en')
            .map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
        </select>
        <button
          onClick={translate}
          disabled={translating}
          style={{
            background: 'var(--color-brand-ink)',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            padding: '8px 16px',
            fontSize: '14px',
            cursor: 'pointer',
            opacity: translating ? 0.6 : 1,
          }}
        >
          {translating ? 'Translating…' : 'Auto-translate'}
        </button>
        <button
          onClick={() => {
            setEditingLang(targetLang);
            setEditSource('');
          }}
          style={{
            background: '#fff',
            border: '1px solid #E5E7EB',
            borderRadius: '6px',
            padding: '8px 16px',
            fontSize: '14px',
            cursor: 'pointer',
          }}
        >
          Add manually
        </button>
      </div>

      {variants.length === 0 && !editingLang && (
        <p style={{ color: '#9CA3AF', fontSize: '14px' }}>
          No language variants yet. Use auto-translate or add one manually.
        </p>
      )}

      {variants.map((v) => (
        <div
          key={v.language}
          style={{ border: '1px solid #E5E7EB', borderRadius: '8px', padding: '16px', marginBottom: '12px' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontWeight: 600 }}>{LANGUAGE_NAMES[v.language] ?? v.language}</span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: '#6B7280' }}>
                {v.translatedBy === 'ai' ? 'AI translated' : 'Manual'}
              </span>
              <button
                onClick={() => {
                  setEditingLang(v.language);
                  setEditSource(v.source);
                }}
                style={{
                  fontSize: '12px',
                  color: 'var(--color-brand)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>
              <button
                onClick={() => deleteVariant(v.language)}
                style={{ fontSize: '12px', color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                Remove
              </button>
            </div>
          </div>
          {editingLang === v.language ? (
            <div>
              <textarea
                value={editSource}
                onChange={(e) => setEditSource(e.target.value)}
                rows={4}
                style={{
                  width: '100%',
                  border: '1px solid #E5E7EB',
                  borderRadius: '6px',
                  padding: '8px',
                  fontSize: '14px',
                  resize: 'vertical',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button
                  onClick={() => saveEdit(v.language)}
                  style={{
                    background: 'var(--color-brand-ink)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  Save
                </button>
                <button
                  onClick={() => setEditingLang(null)}
                  style={{
                    background: '#fff',
                    border: '1px solid #E5E7EB',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: '14px', color: '#374151', whiteSpace: 'pre-wrap', margin: 0 }}>
              {v.source.slice(0, 200)}
              {v.source.length > 200 ? '…' : ''}
            </p>
          )}
        </div>
      ))}

      {editingLang && !variants.find((v) => v.language === editingLang) && (
        <div style={{ border: '1px solid #E5E7EB', borderRadius: '8px', padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontWeight: 600, marginBottom: '8px' }}>{LANGUAGE_NAMES[editingLang] ?? editingLang} (new)</div>
          <textarea
            value={editSource}
            onChange={(e) => setEditSource(e.target.value)}
            rows={4}
            style={{
              width: '100%',
              border: '1px solid #E5E7EB',
              borderRadius: '6px',
              padding: '8px',
              fontSize: '14px',
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button
              onClick={() => saveEdit(editingLang)}
              disabled={!editSource}
              style={{
                background: 'var(--color-brand-ink)',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                padding: '6px 12px',
                fontSize: '14px',
                cursor: 'pointer',
                opacity: !editSource ? 0.6 : 1,
              }}
            >
              Save
            </button>
            <button
              onClick={() => setEditingLang(null)}
              style={{
                background: '#fff',
                border: '1px solid #E5E7EB',
                borderRadius: '6px',
                padding: '6px 12px',
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
