'use client';

import { useState, useRef, useEffect } from 'react';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: Date;
};

const SUGGESTED = [
  'How many partners have confirmed the last announcement?',
  'Which channels failed to receive the last send?',
  'Show me reminder completion rate this month',
  'Draft an announcement about a maintenance window next Tuesday at 2am UTC',
  'How many broadcasts have we used this month?',
];

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

export default function AskPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: "Hi! I'm ChannelOps AI. Ask me anything about your partners, announcements, delivery stats, or reminders. I can also help you draft messages.",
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
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch(`${BASE}/api/ai/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      let reply: string;
      if (res.ok) {
        const data = await res.json() as { reply: string };
        reply = data.reply;
      } else {
        reply = "I'm having trouble connecting right now. Try again in a moment.";
      }

      const assistantMsg: Message = { id: crypto.randomUUID(), role: 'assistant', content: reply, ts: new Date() };
      setMessages(prev => [...prev, assistantMsg]);
    } catch {
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: "I'm having trouble connecting. Make sure the API is running.",
        ts: new Date(),
      };
      setMessages(prev => [...prev, assistantMsg]);
    } finally {
      setLoading(false);
    }
  }

  function fmtTime(d: Date) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div
        className="shrink-0 flex items-center gap-3 px-6 py-4"
        style={{ borderBottom: '1px solid var(--surface-border)' }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center text-sm"
          style={{ background: 'rgba(200,64,0,0.15)', color: '#C84000' }}
        >
          ✦
        </div>
        <div>
          <h1 className="text-sm font-semibold">Ask ChannelOps</h1>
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
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.map(msg => (
          <div
            key={msg.id}
            className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 mt-0.5"
                style={{ background: 'rgba(200,64,0,0.15)', color: '#C84000' }}
              >
                ✦
              </div>
            )}
            <div className={`max-w-[75%] ${msg.role === 'user' ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
              <div
                className="rounded-2xl px-4 py-2.5 text-sm leading-relaxed"
                style={
                  msg.role === 'user'
                    ? { background: '#C84000', color: '#fff', borderBottomRightRadius: 4 }
                    : { background: 'var(--surface)', border: '1px solid var(--surface-border)', borderBottomLeftRadius: 4 }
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
              style={{ background: 'rgba(200,64,0,0.15)', color: '#C84000' }}
            >
              ✦
            </div>
            <div
              className="rounded-2xl px-4 py-2.5 text-sm"
              style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', borderBottomLeftRadius: 4 }}
            >
              <span className="text-slate-500">Thinking…</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Suggested prompts (shown only on first message state) */}
      {messages.length === 1 && (
        <div className="px-6 pb-3">
          <p className="text-xs text-slate-600 mb-2">Try asking:</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED.map(s => (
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
      <div
        className="shrink-0 px-6 py-4"
        style={{ borderTop: '1px solid var(--surface-border)' }}
      >
        <form
          onSubmit={e => { e.preventDefault(); void sendMessage(input); }}
          className="flex gap-3 items-end"
        >
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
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
            style={{ background: '#C84000', color: '#fff', flexShrink: 0 }}
          >
            Send
          </button>
        </form>
        <p className="text-xs text-slate-600 mt-2">
          AI may make mistakes. Verify important information before acting.
        </p>
      </div>
    </div>
  );
}
