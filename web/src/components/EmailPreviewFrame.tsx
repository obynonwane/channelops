'use client';

import { useEffect, useRef, useState } from 'react';

const WIDTHS = { desktop: 640, phone: 375 } as const;
type Width = keyof typeof WIDTHS;

/**
 * The email as a recipient's inbox shows it, at a desktop or a phone width. The HTML comes from our own api and is
 * shown in a sandbox, so nothing in it can run.
 */
export default function EmailPreviewFrame({
  html,
  warnings = [],
  height = 560,
}: {
  html: string;
  warnings?: string[];
  height?: number;
}) {
  const [width, setWidth] = useState<Width>('desktop');
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  const scale = room > 0 ? Math.min(1, room / WIDTHS[width]) : 1;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[var(--color-border)] overflow-hidden text-sm">
          {(['desktop', 'phone'] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWidth(w)}
              aria-pressed={width === w}
              className="px-3 py-1.5 font-semibold"
              style={{
                background: width === w ? 'var(--color-accent)' : 'var(--color-surface)',
                color: width === w ? '#fff' : 'var(--color-text-secondary)',
              }}
            >
              {w === 'desktop' ? 'Computer' : 'Phone'}
            </button>
          ))}
        </div>
      </div>
      {warnings.map((w) => (
        <p key={w} className="text-sm" style={{ color: 'var(--color-warning)' }}>
          {w}
        </p>
      ))}
      <div
        ref={box}
        className="rounded-xl border border-[var(--color-border)] overflow-hidden"
        style={{ background: 'var(--color-surface-subtle)', height }}
      >
        <iframe
          title="How the email will look"
          sandbox=""
          srcDoc={html}
          style={{
            width: WIDTHS[width],
            height: height / scale,
            border: 0,
            display: 'block',
            margin: scale < 1 ? 0 : '0 auto',
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        />
      </div>
    </div>
  );
}
