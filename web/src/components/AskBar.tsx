'use client';

import { useState, useEffect, useRef } from 'react';
import { ask } from '../lib/api';

export function AskBar() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (open) {
      setAnswer('');
      setQuestion('');
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  const submit = async (q: string) => {
    const text = q.trim();
    if (!text || loading) return;
    setQuestion(text);
    setLoading(true);
    try {
      const result = await ask.query(text);
      setAnswer(result.answer);
    } catch {
      setAnswer('Something went wrong. Please try again or open the full Ask page.');
    } finally {
      setLoading(false);
    }
  };

  const SUGGESTIONS = [
    'How many partners confirmed the last announcement?',
    'Which channels had delivery failures this week?',
    "What's the delivery rate for the last 5 sends?",
  ];

  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15,14,12,0.5)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 120,
        backdropFilter: 'blur(2px)',
      }}
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: 12,
          width: '100%',
          maxWidth: 560,
          margin: '0 16px',
          boxShadow: '0 24px 64px rgba(15,14,12,0.25)',
          overflow: 'hidden',
          border: '1px solid #E5E3DF',
        }}
      >
        {/* Input row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '12px 16px',
            borderBottom: answer || loading ? '1px solid #E5E3DF' : 'none',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 16, color: 'var(--color-brand)', flexShrink: 0 }}>✦</span>
          <input
            ref={inputRef}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit(question);
            }}
            placeholder="Ask anything about your workspace…"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              fontSize: 15,
              color: '#0F0E0C',
              background: 'transparent',
              fontFamily: 'inherit',
            }}
          />
          {loading ? (
            <span style={{ color: '#9CA3AF', fontSize: 12, flexShrink: 0 }}>Thinking…</span>
          ) : answer ? (
            <button
              onClick={() => {
                setAnswer('');
                setQuestion('');
                inputRef.current?.focus();
              }}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#9CA3AF',
                fontSize: 12,
                flexShrink: 0,
              }}
            >
              Clear
            </button>
          ) : null}
        </div>

        {/* Answer */}
        {answer && (
          <div
            style={{
              padding: '16px 20px',
              fontSize: 14,
              color: '#0F0E0C',
              lineHeight: 1.65,
              maxHeight: 300,
              overflowY: 'auto',
              borderBottom: '1px solid #E5E3DF',
            }}
          >
            {answer}
            <div style={{ marginTop: 12 }}>
              <a
                href="/ask"
                onClick={() => setOpen(false)}
                style={{ fontSize: 12, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 500 }}
              >
                Open full Ask history →
              </a>
            </div>
          </div>
        )}

        {/* Suggestions */}
        {!answer && !loading && (
          <div style={{ padding: '12px 16px 14px' }}>
            <p
              style={{
                margin: '0 0 8px',
                fontSize: 11,
                color: '#9CA3AF',
                fontWeight: 600,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              Try asking
            </p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => void submit(s)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '7px 12px',
                  borderRadius: 6,
                  border: '1px solid #E5E3DF',
                  background: '#F7F6F3',
                  marginBottom: 5,
                  fontSize: 13,
                  color: '#374151',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Footer */}
        <div
          style={{
            padding: '8px 16px',
            borderTop: '1px solid #E5E3DF',
            fontSize: 11,
            color: '#9CA3AF',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>⌘K to toggle</span>
          <span>ESC to close · Enter to send</span>
        </div>
      </div>
    </div>
  );
}
