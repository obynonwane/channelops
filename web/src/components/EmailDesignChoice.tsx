'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import {
  KEPT_DESIGN,
  emailDesigns,
  emailSignature,
  type DesignPreview,
  type EmailDesign,
} from '../lib/email-designs-api';
import { useDebounced } from '../lib/use-debounced';
import EmailPreviewFrame from './EmailPreviewFrame';
import { DesignThumb } from './LookGallery';

const label = { fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' } as const;
const muted = { color: 'var(--color-text-secondary)' } as const;

type Listed = { spaceId: string; designs: EmailDesign[]; complete: boolean };

/** The Space's designs; `complete` is false until they have loaded for this Space, after a failure, and when there are more than one page. */
function useDesigns(spaceId: string): { designs: EmailDesign[]; complete: boolean } {
  const [listed, setListed] = useState<Listed>({ spaceId: '', designs: [], complete: false });
  useEffect(() => {
    if (!spaceId) return;
    let stale = false;
    emailDesigns
      .list(spaceId)
      .then((r) => !stale && setListed({ spaceId, designs: r.designs, complete: !r.nextCursor }))
      .catch(() => !stale && setListed({ spaceId, designs: [], complete: false }));
    return () => {
      stale = true;
    };
  }, [spaceId]);
  return listed.spaceId === spaceId ? listed : { designs: [], complete: false };
}

function usePreview(input: {
  spaceId: string;
  design: EmailDesign | undefined;
  signature: string;
  subject: string;
  bodyText: string;
}) {
  const { spaceId, design, signature, subject, bodyText } = input;
  const [preview, setPreview] = useState<DesignPreview | null>(null);
  const [problem, setProblem] = useState('');
  const settledSignature = useDebounced(signature, 500);
  const settledSubject = useDebounced(subject || 'Your title', 500);
  const settledBody = useDebounced(bodyText || 'Your message will appear here.', 500);
  useEffect(() => {
    if (!design) return;
    let stale = false;
    emailDesigns
      .preview({
        spaceId,
        design: design.content,
        ack: false,
        signature: settledSignature,
        subject: settledSubject,
        bodyText: settledBody,
      })
      .then((p) => {
        if (stale) return;
        setPreview(p);
        setProblem('');
      })
      .catch(
        (err: unknown) => !stale && setProblem(err instanceof Error ? err.message : 'The preview could not be made.'),
      );
    return () => {
      stale = true;
    };
  }, [spaceId, design, settledSignature, settledSubject, settledBody]);
  return { preview, problem };
}

const NO_DESIGN = (
  <div
    aria-hidden="true"
    className="flex items-center justify-center text-xs"
    style={{
      background: 'var(--color-surface-subtle)',
      borderRadius: 10,
      minHeight: 96,
      color: 'var(--color-text-secondary)',
    }}
  >
    Plain email
  </div>
);

function Card({
  name,
  checked,
  onPick,
  children,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={name}
      onClick={onPick}
      className="text-left rounded-xl border p-1.5 transition-shadow hover:shadow-md"
      style={{
        borderColor: checked ? 'var(--color-accent)' : 'var(--color-border)',
        boxShadow: checked ? '0 0 0 2px var(--color-accent)' : undefined,
        background: 'var(--color-surface)',
      }}
    >
      {children}
      <div className="px-1 pt-1.5 pb-0.5 text-sm font-semibold truncate">{name}</div>
    </button>
  );
}

function ChosenBar({
  chosen,
  name,
  total,
  open,
  onToggle,
}: {
  chosen: EmailDesign | undefined;
  name: string;
  total: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls="email-design-choices"
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-xl border p-2 text-left"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <span style={{ width: 56, height: 48, overflow: 'hidden', borderRadius: 6, flexShrink: 0 }}>
        {chosen ? <DesignThumb small content={chosen.content} /> : null}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold truncate">{name}</span>
        <span className="block text-xs" style={muted}>
          {open ? 'Close the list' : `Change the design (${total} saved)`}
        </span>
      </span>
      <span aria-hidden="true" style={muted}>
        {open ? '▴' : '▾'}
      </span>
    </button>
  );
}

function Choices({
  designs,
  designId,
  kept,
  onPick,
}: {
  designs: EmailDesign[];
  designId: string;
  kept: boolean;
  onPick: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = designs.filter((d) => d.name.toLowerCase().includes(term));
  return (
    <div id="email-design-choices" className="space-y-2">
      {designs.length > 0 && (
        <input
          type="search"
          className="field"
          placeholder="Search your designs"
          aria-label="Search your designs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <div
        role="radiogroup"
        aria-labelledby="email-design-label"
        className="grid gap-3 overflow-y-auto pr-1"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', maxHeight: 380 }}
      >
        {!term && (
          <Card name="Standard look" checked={designId === '' && !kept} onPick={() => onPick('')}>
            {NO_DESIGN}
          </Card>
        )}
        {kept && !term && (
          <Card name="The design this draft already has" checked onPick={() => onPick(KEPT_DESIGN)}>
            {NO_DESIGN}
          </Card>
        )}
        {shown.map((d) => (
          <Card key={d.id} name={d.name} checked={d.id === designId} onPick={() => onPick(d.id)}>
            <DesignThumb small content={d.content} />
          </Card>
        ))}
      </div>
      {term && shown.length === 0 && (
        <p className="text-sm" style={muted}>
          No design has that name.
        </p>
      )}
    </div>
  );
}

function DesignSelect({
  designs,
  designId,
  kept,
  onPick,
}: {
  designs: EmailDesign[];
  designId: string;
  kept: boolean;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(designId === '');
  const chosen = designs.find((d) => d.id === designId);
  const name = kept ? 'The design this draft already has' : (chosen?.name ?? 'Standard look');
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span id="email-design-label" style={{ ...label, ...muted }}>
          Email design
        </span>
        <Link href="/designs" className="text-sm underline" style={muted}>
          {designs.length === 0 ? 'Make a design' : 'Manage designs'}
        </Link>
      </div>
      <ChosenBar chosen={chosen} name={name} total={designs.length} open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <Choices
          designs={designs}
          designId={designId}
          kept={kept}
          onPick={(id) => {
            onPick(id);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

type Text = { spaceId: string; signature: string; subject: string; bodyText: string };

function SavedSignOff({ value, onUse }: { value: string; onUse: (v: string) => void }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    emailSignature
      .get()
      .then((r) => setSaved(r.signature))
      .catch(() => setSaved(null));
  }, []);
  async function run(job: () => Promise<string | null>) {
    setProblem('');
    try {
      setSaved(await job());
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'That did not work. Try again.');
    }
  }
  const link = 'text-xs underline';
  return (
    <div className="flex items-center gap-3 flex-wrap">
      {saved && saved !== value && (
        <button type="button" className={link} style={muted} onClick={() => onUse(saved)}>
          Use my saved sign-off
        </button>
      )}
      {value.trim() && value !== saved && (
        <button
          type="button"
          className={link}
          style={muted}
          onClick={() => void run(async () => (await emailSignature.save(value)).signature)}
        >
          Save this as my sign-off
        </button>
      )}
      {saved && (
        <button
          type="button"
          className={link}
          style={muted}
          onClick={() => void run(async () => (await emailSignature.remove(), null))}
        >
          Forget my saved sign-off
        </button>
      )}
      {problem && (
        <span className="text-xs text-red-600" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}

function SignOffAndPreview({
  text,
  design,
  onSignature,
}: {
  text: Text;
  design: EmailDesign | undefined;
  onSignature: (v: string) => void;
}) {
  const [showing, setShowing] = useState(false);
  const { preview, problem } = usePreview({ ...text, design: showing ? design : undefined });
  return (
    <div className="mt-3 space-y-3">
      <label className="block text-sm">
        <span style={muted}>Sign-off (optional, only for this email)</span>
        <textarea
          className="field"
          rows={3}
          maxLength={1000}
          placeholder={'Kind regards,\nYour name'}
          value={text.signature}
          onChange={(e) => onSignature(e.target.value)}
        />
      </label>
      <SavedSignOff value={text.signature} onUse={onSignature} />
      {design && (
        <button type="button" className="btn btn-secondary" onClick={() => setShowing((v) => !v)}>
          {showing ? 'Hide the email' : 'See how the email will look'}
        </button>
      )}
      {showing && problem && (
        <p className="text-sm text-red-600" role="alert">
          {problem}
        </p>
      )}
      {showing && preview && (
        <>
          <p className="text-xs" style={muted}>
            This shows your message as you wrote it. Formatting such as bold is applied when you review the message.
          </p>
          <EmailPreviewFrame html={preview.html} warnings={preview.warnings} height={520} />
        </>
      )}
    </div>
  );
}

/** Choose how an email looks: one of the Space's saved designs, or none, and the sender's own sign-off. */
export default function EmailDesignChoice({
  spaceId,
  designId,
  signature,
  subject,
  bodyText,
  onChange,
}: {
  spaceId: string;
  designId: string;
  signature: string;
  subject: string;
  bodyText: string;
  onChange: (next: { designId: string; signature: string }) => void;
}) {
  const { designs, complete } = useDesigns(spaceId);
  const chosen = designs.find((d) => d.id === designId);
  const kept = designId === KEPT_DESIGN;
  useEffect(() => {
    if (complete && designId && !kept && !chosen) onChange({ designId: '', signature });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a design that is not in this Space's list is dropped
  }, [complete, designId, chosen]);

  return (
    <div style={{ marginBottom: 24 }}>
      <DesignSelect
        designs={designs}
        designId={designId}
        kept={kept}
        onPick={(id) => onChange({ designId: id, signature })}
      />
      {(chosen || kept) && (
        <SignOffAndPreview
          text={{ spaceId, signature, subject, bodyText }}
          design={chosen}
          onSignature={(v) => onChange({ designId, signature: v })}
        />
      )}
    </div>
  );
}
