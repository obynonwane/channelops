'use client';

import { useEffect, useRef, useState } from 'react';
import { spaces as api, type SpacePerson } from '../lib/api';
import { roleLabel } from '../lib/choose-space';

const ORDER = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'];

export function SpacePeoplePanel({
  spaceId,
  spaceName,
  onClose,
}: {
  spaceId: string;
  spaceName: string;
  onClose: () => void;
}) {
  const [people, setPeople] = useState<SpacePerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    api
      .people(spaceId)
      .then((r) => setPeople(r.people))
      .catch(() => setFailed(true));
  }, [spaceId]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sorted = [...(people ?? [])].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));

  return (
    <div className="cs-scrim" onClick={onClose}>
      <aside
        className="cs-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`People in ${spaceName}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cs-sheet-head">
          <div>
            <p className="cs-eyebrow">People in</p>
            <h2 className="cs-sheet-title">{spaceName}</h2>
          </div>
          <button ref={closeRef} type="button" className="cs-quiet" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        {failed && <p className="cs-muted">We could not load the people just now. Try again in a moment.</p>}
        {!failed && people === null && <p className="cs-muted">Loading…</p>}
        {people && people.length === 0 && <p className="cs-muted">Nobody is in this Space yet.</p>}
        <ul className="cs-people">
          {sorted.map((p, i) => (
            <li key={`${p.name}-${i}`}>
              <span className="cs-avatar" aria-hidden="true">
                {p.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="cs-person-name">{p.name}</span>
              <span className="cs-role">{roleLabel(p.role)}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
