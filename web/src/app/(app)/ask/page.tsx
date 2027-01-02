'use client';

import { useState, useRef, useEffect } from 'react';

const APP_NAME = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'Sako';
import { ask } from '../../../lib/api';
import { PageContainer } from '../../../components/PageContainer';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: Date;
};

const SUGGESTED = [
  'How many partners confirmed the last announcement?',
  'Which channels had delivery failures this week?',
  'Show me partners with unresolved conversations',
  'What is my delivery rate for the last 5 announcements?',
  'Which platform has the most channels connected?',
];

export default function AskPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hi! Ask me anything about your workspace — announcements, delivery stats, partners, channels, or conversations. I'll look at your live data and answer in plain English.`,
      ts: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function sendMessage(text: string) {
    if (!text.trim() || loading) return;
    const userMsg: Message = { id: crypto.randomUUID(), role: 'user', content: text, ts: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const data = await ask.query(text);
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.answer,
        ts: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: err instanceof Error ? err.message : "I'm having trouble connecting. Make sure the API is running.",
        ts: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setLoading(false);
    }
  }

  function fmtTime(d: Date) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return (
    <PageContainer padded={false} className="flex flex-col h-full px-4 md:px-10">
      {/* Header */}
      <div
        className="shrink-0 flex items-center gap-3 px-0 py-4"
        style={{ borderBottom: '1px solid var(--surface-border)' }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center text-sm"
          style={{ background: 'rgba(var(--color-brand-rgb), 0.15)', color: 'var(--color-brand)' }}
        >
          ✦
        </div>
        <div>
          <h1 className="text-sm font-semibold">Ask {APP_NAME}</h1>
          <p className="text-xs text-slate-500">AI assistant for your partner network</p>
        </div>
        <div className="ml-auto">
          <span
            className="text-xs px-2 py-0.5 rounded-full font-medium"
            style={{ background: 'rgba(74,222,128,0.1)', color: '#4ADE80' }}
          >
            Claude powered
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-0 py-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 mt-0.5"
                style={{ background: 'rgba(var(--color-brand-rgb), 0.15)', color: 'var(--color-brand)' }}
              >
                ✦
              </div>
            )}
            <div className={`max-w-[75%] ${msg.role === 'user' ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
              <div
                className="rounded-2xl px-4 py-2.5 text-sm leading-relaxed"
                style={
                  msg.role === 'user'
                    ? { background: 'var(--color-brand-ink)', color: '#fff', borderBottomRightRadius: 4 }
                    : {
                        background: 'var(--surface)',
                        border: '1px solid var(--surface-border)',
                        borderBottomLeftRadius: 4,
                      }
                }
              >
                {msg.content}
              </div>
              <span className="text-xs text-slate-600 px-1">{fmtTime(msg.ts)}</span>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-3 justify-start">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 mt-0.5"
              style={{ background: 'rgba(var(--color-brand-rgb), 0.15)', color: 'var(--color-brand)' }}
            >
              ✦
            </div>
            <div
              className="rounded-2xl px-4 py-2.5 text-sm"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--surface-border)',
                borderBottomLeftRadius: 4,
              }}
            >
              <span className="text-slate-500">Thinking…</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Suggested prompts (shown only on first message state) */}
      {messages.length === 1 && (
        <div className="px-0 pb-3">
          <p className="text-xs text-slate-600 mb-2">Try asking:</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED.map((s) => (
              <button
                key={s}
                onClick={() => sendMessage(s)}
                className="text-xs px-3 py-1.5 rounded-full transition-colors hover:opacity-80"
                style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: '#94a3b8' }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <div className="shrink-0 px-0 py-4" style={{ borderTop: '1px solid var(--surface-border)' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex gap-3 items-end"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            rows={1}
            placeholder="Ask about partners, announcements, or draft a message…"
            className="flex-1 resize-none rounded-xl px-4 py-2.5 text-sm"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              outline: 'none',
              fontFamily: 'inherit',
              lineHeight: 1.5,
            }}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-40"
            style={{ background: 'var(--color-brand-ink)', color: '#fff', flexShrink: 0 }}
          >
            Send
          </button>
        </form>
        <p className="text-xs text-slate-600 mt-2">AI may make mistakes. Verify important information before acting.</p>
      </div>
    </PageContainer>
  );
}
