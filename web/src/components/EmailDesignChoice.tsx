'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { emailDesigns, type DesignPreview, type EmailDesign } from '../lib/email-designs-api';
import { useDebounced } from '../lib/use-debounced';
import EmailPreviewFrame from './EmailPreviewFrame';

const label = { fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase' } as const;
const muted = { color: 'var(--color-text-secondary)' } as const;

function useDesigns(spaceId: string): { designs: EmailDesign[]; loaded: boolean } {
  const [state, setState] = useState<{ designs: EmailDesign[]; loaded: boolean }>({ designs: [], loaded: false });
  useEffect(() => {
    setState({ designs: [], loaded: false });
    if (!spaceId) return;
    let stale = false;
    emailDesigns
      .list(spaceId)
      .then((r) => !stale && setState({ designs: r.designs, loaded: true }))
      .catch(() => !stale && setState({ designs: [], loaded: true }));
    return () => {
      stale = true;
    };
  }, [spaceId]);
  return state;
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
  const { designs, loaded } = useDesigns(spaceId);
  const [showing, setShowing] = useState(false);
  const chosen = designs.find((d) => d.id === designId);
  useEffect(() => {
    if (loaded && designId && !chosen) onChange({ designId: '', signature });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a design that is not in this Space's list is dropped
  }, [loaded, designId, chosen]);
  const { preview, problem } = usePreview({
    spaceId,
    design: showing ? chosen : undefined,
    signature,
    subject,
    bodyText,
  });

  return (
    <div style={{ marginBottom: 24 }}>
      <div className="flex items-center gap-3 flex-wrap">
        <label htmlFor="email-design" style={{ ...label, ...muted }}>
          Email design
        </label>
        <select
          id="email-design"
          className="field"
          style={{ width: 'auto', minWidth: 200 }}
          value={chosen ? designId : ''}
          onChange={(e) => onChange({ designId: e.target.value, signature })}
        >
          <option value="">Standard look</option>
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
      {chosen && (
        <div className="mt-3 space-y-3">
          <label className="block text-sm">
            <span style={muted}>Sign-off (optional, only for this email)</span>
            <textarea
              className="field"
              rows={3}
              maxLength={1000}
              placeholder={'Kind regards,\nYour name'}
              value={signature}
              onChange={(e) => onChange({ designId, signature: e.target.value })}
            />
          </label>
          <button type="button" className="btn btn-secondary" onClick={() => setShowing((v) => !v)}>
            {showing ? 'Hide the email' : 'See how the email will look'}
          </button>
          {showing && problem && (
            <p className="text-sm text-red-600" role="alert">
              {problem}
            </p>
          )}
          {showing && preview && <EmailPreviewFrame html={preview.html} warnings={preview.warnings} height={520} />}
        </div>
      )}
    </div>
  );
}
