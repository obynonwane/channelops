'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { KEPT_DESIGN, emailDesigns, type DesignPreview, type EmailDesign } from '../lib/email-designs-api';
import { useDebounced } from '../lib/use-debounced';
import EmailPreviewFrame from './EmailPreviewFrame';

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
  const known = kept || designs.some((d) => d.id === designId);
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <label htmlFor="email-design" style={{ ...label, ...muted }}>
        Email design
      </label>
      <select
        id="email-design"
        className="field"
        style={{ width: 'auto', minWidth: 200 }}
        value={known ? designId : ''}
        onChange={(e) => onPick(e.target.value)}
      >
        <option value="">Standard look</option>
        {kept && <option value={KEPT_DESIGN}>The design this draft already has</option>}
        {designs.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <Link href="/designs" className="text-sm underline" style={muted}>
        {designs.length === 0 ? 'Make a design' : 'Manage designs'}
      </Link>
    </div>
  );
}

type Text = { spaceId: string; signature: string; subject: string; bodyText: string };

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
