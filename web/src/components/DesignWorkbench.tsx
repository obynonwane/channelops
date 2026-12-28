'use client';

import { LibrarySpace } from './PictureLibrary';
import { useEffect, useState } from 'react';
import { emailDesigns, type DesignContent, type DesignPreview, type EmailDesign } from '../lib/email-designs-api';
import { useDebounced } from '../lib/use-debounced';
import DesignEditor from './DesignEditor';
import EmailPreviewFrame from './EmailPreviewFrame';

const SAMPLE_BODY =
  'Hello team,\n\nHere is a short example of how your message will look in this design. Links such as https://example.com are shown in your button colour.\n\nThank you for reading.';

function useDesignPreview(spaceId: string, design: DesignContent, ack: boolean) {
  const [preview, setPreview] = useState<DesignPreview | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let stale = false;
    emailDesigns
      .preview({
        spaceId,
        design,
        signature: 'Kind regards,\nYour name',
        subject: 'A message from your team',
        bodyText: SAMPLE_BODY,
        ack,
      })
      .then((p) => {
        if (stale) return;
        setPreview(p);
        setProblem('');
      })
      .catch((err: unknown) => {
        if (!stale) setProblem(err instanceof Error ? err.message : 'The preview could not be made.');
      });
    return () => {
      stale = true;
    };
  }, [spaceId, design, ack]);
  return { preview, problem };
}

function SaveBar({
  dirty,
  saving,
  saved,
  canSave,
  onSave,
}: {
  dirty: boolean;
  saving: boolean;
  saved: boolean;
  canSave: boolean;
  onSave: () => void;
}) {
  const note = saved ? 'Saved' : dirty && !saving ? 'You have changes that are not saved' : '';
  return (
    <div className="flex items-center gap-3">
      <button type="button" className="btn btn-primary" disabled={!canSave} onClick={onSave}>
        {saving ? 'Saving…' : 'Save design'}
      </button>
      <span className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
        {note}
      </span>
    </div>
  );
}

function PreviewSide({
  preview,
  withButton,
  onWithButton,
}: {
  preview: DesignPreview | null;
  withButton: boolean;
  onWithButton: (v: boolean) => void;
}) {
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={withButton} onChange={(e) => onWithButton(e.target.checked)} />
        Show the confirmation button
      </label>
      {preview ? (
        <EmailPreviewFrame html={preview.html} warnings={preview.warnings} />
      ) : (
        <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          Making the preview…
        </p>
      )}
    </div>
  );
}

function useSave(design: EmailDesign, onSaved: (d: EmailDesign) => void) {
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  async function save(name: string, content: DesignContent) {
    setSaving(true);
    setProblem('');
    try {
      onSaved((await emailDesigns.update(design.id, { name: name.trim(), content })).design);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Your changes were not saved. Try again.');
    } finally {
      setSaving(false);
    }
  }
  return { problem, saving, saved, save };
}

/** Edits one design on the left and shows the email it makes on the right. */
export default function DesignWorkbench({
  design,
  onSaved,
}: {
  design: EmailDesign;
  onSaved: (d: EmailDesign) => void;
}) {
  const [name, setName] = useState(design.name);
  const [content, setContent] = useState<DesignContent>(design.content);
  const [withButton, setWithButton] = useState(false);
  const { preview, problem: previewProblem } = useDesignPreview(design.spaceId, useDebounced(content, 400), withButton);
  const { problem, saving, saved, save } = useSave(design, onSaved);
  const dirty = name.trim() !== design.name || JSON.stringify(content) !== JSON.stringify(design.content);
  const shown = problem || previewProblem;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,540px)_minmax(0,1fr)]">
      <div className="space-y-4">
        <label className="block text-sm card p-5">
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-secondary)' }}>
            Name
          </span>
          <input className="field" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <LibrarySpace.Provider value={design.spaceId}>
          <DesignEditor
            content={content}
            onChange={setContent}
            upload={(file) => emailDesigns.uploadImage(design.spaceId, file)}
          />
        </LibrarySpace.Provider>
        <SaveBar
          dirty={dirty}
          saving={saving}
          saved={saved}
          canSave={dirty && !saving && Boolean(name.trim())}
          onSave={() => save(name, content)}
        />
        {shown && (
          <p className="text-sm text-red-600" role="alert">
            {shown}
          </p>
        )}
      </div>
      <div className="lg:sticky lg:top-4 self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <PreviewSide preview={preview} withButton={withButton} onWithButton={setWithButton} />
      </div>
    </div>
  );
}
