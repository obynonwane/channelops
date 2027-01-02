'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { auth } from '../lib/api';
import { placeCard, START_TOUR_EVENT, TOUR_SEEN_KEY, TOUR_STEPS, type Box, type TourStep } from './tour-steps';

interface Props {
  onOpenSidebar: () => void;
  onCloseSidebar: () => void;
}

type Phase = 'idle' | 'welcome' | 'tour';

const Z = 1000;
const FONT_DISPLAY = 'var(--font-sora), system-ui, sans-serif';

const CSS = `
@keyframes tour-rise { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes tour-fade { from { opacity: 0; } to { opacity: 1; } }
.tour-rise { animation: tour-rise 260ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.tour-fade { animation: tour-fade 200ms ease both; }
@media (prefers-reduced-motion: reduce) { .tour-rise, .tour-fade { animation: none; } }
`;

function readSeenMark(): boolean {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenMark(): void {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, '1');
  } catch {
    /* the mark is a fallback only */
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function findTarget(name: string): HTMLElement | null {
  const found = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`));
  return (
    found.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) ?? null
  );
}

function stepsOnScreen(): TourStep[] {
  return TOUR_STEPS.filter((s) => findTarget(s.target));
}

function measure(name: string): Box | null {
  const el = findTarget(name);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

function useTargetBox(name: string | undefined): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    if (!name) return;
    const update = () => setBox((prev) => (sameBox(prev, measure(name)) ? prev : measure(name)));
    update();
    const timer = window.setInterval(update, 150);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [name]);
  return box;
}

function trapTab(e: KeyboardEvent, container: HTMLElement | null): void {
  if (e.key !== 'Tab' || !container) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])'));
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  if (!container.contains(document.activeElement)) {
    e.preventDefault();
    first.focus();
  } else if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

const PRIMARY_BUTTON = {
  background: 'var(--color-brand)',
  color: 'var(--color-surface)',
  border: 'none',
  borderRadius: 999,
  padding: '10px 20px',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
} as const;

const QUIET_BUTTON = {
  background: 'transparent',
  color: 'var(--color-text-secondary)',
  border: 'none',
  padding: '10px 12px',
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
} as const;

function Illustration() {
  const dots = [
    { x: 40, y: 22 },
    { x: 40, y: 58 },
    { x: 40, y: 94 },
    { x: 200, y: 22 },
    { x: 200, y: 58 },
    { x: 200, y: 94 },
  ];
  return (
    <svg
      viewBox="0 0 240 116"
      width="240"
      height="116"
      aria-hidden="true"
      style={{ display: 'block', margin: '0 auto' }}
    >
      {dots.map((d) => (
        <line
          key={`${d.x}-${d.y}`}
          x1="120"
          y1="58"
          x2={d.x}
          y2={d.y}
          stroke="var(--color-brand-border)"
          strokeWidth="2"
        />
      ))}
      {dots.map((d) => (
        <circle
          key={`c${d.x}-${d.y}`}
          cx={d.x}
          cy={d.y}
          r="10"
          fill="var(--color-surface)"
          stroke="var(--color-brand)"
          strokeWidth="2"
        />
      ))}
      <circle cx="120" cy="58" r="22" fill="var(--color-brand)" />
      <path
        d="M110 58h20M124 51l7 7-7 7"
        stroke="var(--color-surface)"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WelcomeCard({ name, onStart, onSkip }: { name: string; onStart: () => void; onSkip: () => void }) {
  const primary = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => primary.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => trapTab(e, card.current);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div
      className="tour-fade"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z,
        background: 'var(--overlay-dim)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-welcome-title"
        className="tour-rise"
        style={{
          width: '100%',
          maxWidth: 440,
          background: 'var(--color-surface)',
          borderRadius: 20,
          boxShadow: 'var(--shadow-popover)',
          overflow: 'hidden',
          textAlign: 'center',
        }}
      >
        <div style={{ background: 'var(--color-brand-light)', padding: '28px 24px 20px' }}>
          <Illustration />
        </div>
        <div style={{ padding: '24px 28px 26px' }}>
          <h2
            id="tour-welcome-title"
            style={{ fontFamily: FONT_DISPLAY, fontSize: 26, lineHeight: 1.2, margin: 0, color: 'var(--color-text)' }}
          >
            {name ? `Welcome to ChannelOps, ${name}` : 'Welcome to ChannelOps'}
          </h2>
          <p style={{ margin: '10px 0 22px', color: 'var(--color-text-secondary)', fontSize: 15, lineHeight: 1.5 }}>
            Write once. Deliver everywhere. Track every response.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <button ref={primary} type="button" onClick={onStart} style={PRIMARY_BUTTON}>
              Show me around
            </button>
            <button type="button" onClick={onSkip} style={QUIET_BUTTON}>
              Skip for now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Dots({ count, active }: { count: number; active: number }) {
  return (
    <div aria-hidden="true" style={{ display: 'flex', gap: 5 }}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          style={{
            height: 6,
            width: i === active ? 18 : 6,
            borderRadius: 3,
            background: i === active ? 'var(--color-brand)' : 'var(--color-border-strong)',
            transition: prefersReducedMotion() ? 'none' : 'width 200ms ease',
          }}
        />
      ))}
    </div>
  );
}

interface TourCardProps {
  step: TourStep;
  index: number;
  total: number;
  box: Box | null;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
}

function useCardPlacement(card: React.RefObject<HTMLDivElement | null>, box: Box | null) {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const h = card.current?.offsetHeight ?? 0;
    if (h > 0 && h !== height) setHeight(h);
  });
  if (!box) return null;
  return placeCard(box, { width: window.innerWidth, height: window.innerHeight }, height || undefined);
}

function TourCard({ step, index, total, box, onBack, onNext, onSkip }: TourCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const last = index === total - 1;
  useEffect(() => next.current?.focus(), [index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => trapTab(e, card.current);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const place = useCardPlacement(card, box);
  return (
    <div
      ref={card}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-step-title"
      className="tour-rise"
      key={step.id}
      style={{
        position: 'fixed',
        zIndex: Z + 2,
        left: place?.left ?? 12,
        top: place?.top ?? 12,
        width: place?.width ?? 316,
        background: 'var(--color-surface)',
        borderRadius: 14,
        boxShadow: 'var(--shadow-popover)',
        padding: '18px 18px 14px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-brand)' }}>
          {index + 1} of {total}
        </span>
        <Dots count={total} active={index} />
      </div>
      <h3
        id="tour-step-title"
        style={{ fontFamily: FONT_DISPLAY, fontSize: 19, margin: '0 0 4px', color: 'var(--color-text)' }}
      >
        {step.title}
      </h3>
      <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
        {step.body}
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button type="button" onClick={onSkip} style={{ ...QUIET_BUTTON, padding: '8px 4px', fontSize: 13 }}>
          Skip tour
        </button>
        <div style={{ display: 'flex', gap: 6 }}>
          {index > 0 && (
            <button type="button" onClick={onBack} style={{ ...QUIET_BUTTON, padding: '8px 12px' }}>
              Back
            </button>
          )}
          <button ref={next} type="button" onClick={onNext} style={{ ...PRIMARY_BUTTON, padding: '8px 18px' }}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Spotlight({ box, onClose }: { box: Box | null; onClose: () => void }) {
  const pad = 6;
  const style = box
    ? {
        left: box.left - pad,
        top: box.top - pad,
        width: box.width + pad * 2,
        height: box.height + pad * 2,
        boxShadow: '0 0 0 9999px var(--overlay-dim), 0 0 0 2px var(--color-brand)',
      }
    : { left: '50%', top: '50%', width: 0, height: 0, boxShadow: '0 0 0 9999px var(--overlay-dim)' };
  return (
    <>
      <div onClick={onClose} aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: Z }} />
      <div
        data-testid="tour-spotlight"
        aria-hidden="true"
        style={{
          position: 'fixed',
          zIndex: Z + 1,
          borderRadius: 10,
          pointerEvents: 'none',
          transition: prefersReducedMotion() ? 'none' : 'all 280ms cubic-bezier(0.4, 0, 0.2, 1)',
          ...style,
        }}
      />
    </>
  );
}

function TourSteps({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const box = useTargetBox(step?.target);
  const forward = useCallback(
    () => (index === steps.length - 1 ? onDone() : setIndex(index + 1)),
    [index, steps.length, onDone],
  );
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && index < steps.length - 1) forward();
      else if (e.key === 'ArrowLeft') back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [forward, back, index, steps.length]);
  useEffect(() => {
    if (steps.length === 0) onDone();
  }, [steps.length, onDone]);
  useEffect(() => {
    if (step) findTarget(step.target)?.scrollIntoView?.({ block: 'nearest' });
  }, [step]);
  if (!step) return null;
  return (
    <>
      <Spotlight box={box} onClose={onDone} />
      <TourCard
        step={step}
        index={index}
        total={steps.length}
        box={box}
        onBack={back}
        onNext={forward}
        onSkip={onDone}
      />
    </>
  );
}

interface Account {
  seen: boolean;
  name: string;
}

async function loadAccount(): Promise<Account | null> {
  const [me, session] = await Promise.allSettled([auth.me(), auth.session()]);
  if (me.status !== 'fulfilled') return null;
  const full = session.status === 'fulfilled' ? (session.value.user?.name ?? '') : '';
  return { seen: me.value.tourSeen === true || readSeenMark(), name: full.split(' ')[0] ?? '' };
}

export function WelcomeTour({ onOpenSidebar, onCloseSidebar }: Props) {
  const pathname = usePathname();
  const [account, setAccount] = useState<Account | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [steps, setSteps] = useState<TourStep[]>([]);
  const replay = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void loadAccount().then(setAccount);
  }, []);

  useEffect(() => {
    if (account && !account.seen && phase === 'idle' && pathname !== '/onboarding') {
      previousFocus.current = document.activeElement as HTMLElement | null;
      setPhase('welcome');
    }
  }, [account, phase, pathname]);

  const begin = useCallback(
    (isReplay: boolean) => {
      replay.current = isReplay;
      previousFocus.current ??= document.activeElement as HTMLElement | null;
      onOpenSidebar();
      setSteps(stepsOnScreen());
      setPhase('tour');
    },
    [onOpenSidebar],
  );

  const finish = useCallback(() => {
    setPhase('idle');
    if (phase === 'tour') onCloseSidebar();
    if (!replay.current || account?.seen === false) {
      setAccount((a) => (a ? { ...a, seen: true } : a));
      auth.markTourSeen().catch(writeSeenMark);
    }
    replay.current = false;
  }, [phase, account, onCloseSidebar]);

  useEffect(() => {
    if (phase !== 'idle') return;
    previousFocus.current?.focus();
    previousFocus.current = null;
  }, [phase]);

  useEffect(() => {
    const onStart = () => begin(true);
    window.addEventListener(START_TOUR_EVENT, onStart);
    return () => window.removeEventListener(START_TOUR_EVENT, onStart);
  }, [begin]);

  useEffect(() => {
    if (phase === 'idle') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [phase, finish]);

  return (
    <>
      <style>{CSS}</style>
      {phase === 'welcome' && <WelcomeCard name={account?.name ?? ''} onStart={() => begin(false)} onSkip={finish} />}
      {phase === 'tour' && <TourSteps steps={steps} onDone={finish} />}
    </>
  );
}
