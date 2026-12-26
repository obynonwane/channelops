'use client';

import { useId } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import { useOrgRole } from '../lib/use-can-run-space';
import { canRunSpace } from '../lib/space-permissions';

/** Says which Space a new channel is added to, and lets the person pick another Space they can add channels to. */
export default function AddingToSpace() {
  const id = useId();
  const { spacesLoaded, activeSpaceId, activeSpace, joinedSpaces, setActiveSpaceId } = useSpace();
  const orgRole = useOrgRole();
  if (!spacesLoaded || orgRole === undefined) return null;
  const choices = joinedSpaces.filter((s) => canRunSpace(orgRole, s.myRole));
  const many = choices.length > 1 || (choices.length === 1 && choices[0]?.id !== activeSpaceId);
  return (
    <div className="text-sm text-slate-600 space-y-1">
      {activeSpace ? (
        <p>
          Adding to the <strong className="text-slate-800">{activeSpace.name}</strong> Space.
        </p>
      ) : (
        <p>Choose the Space this channel is added to.</p>
      )}
      {many && (
        <label htmlFor={id} className="flex items-center gap-2">
          <span>Space</span>
          <select
            id={id}
            value={activeSpaceId ?? ''}
            onChange={(e) => setActiveSpaceId(e.target.value)}
            className="rounded-lg px-2 py-1 bg-white border border-slate-300 text-slate-900"
          >
            {!activeSpaceId && <option value="">Choose a Space…</option>}
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
