'use client';

const muted = { color: 'var(--color-text-secondary)' } as const;

/** Hides the list of designs so the editor and preview get the whole width, and brings it back. */
export default function ListToggle({ tucked, onToggle }: { tucked: boolean; onToggle: () => void }) {
  return (
    <div className="hidden lg:flex justify-start mb-2">
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm font-semibold"
        style={muted}
        aria-pressed={tucked}
        title={tucked ? 'Show the list of designs' : 'Hide the list of designs to give the editor more room'}
        onClick={onToggle}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="3" width="14" height="12" rx="2" />
          <path d="M7 3v12" />
          {tucked ? <path d="m10.5 7 2 2-2 2" /> : <path d="m12.5 7-2 2 2 2" />}
        </svg>
        {tucked ? 'Show designs' : 'Hide designs'}
      </button>
    </div>
  );
}
