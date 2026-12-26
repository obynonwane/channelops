'use client';

import { useEffect, useId, useSyncExternalStore } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import { useOrgRole } from '../lib/use-can-run-space';
import { canRunSpace } from '../lib/space-permissions';
import { addingSpaceChoice, onAddingSpaceChange, setAddingSpace } from '../lib/recent-spaces';

/** The Space a channel is added to: the one chosen in the form, else the active one. */
export function useAddingSpaceId(): string | null {
  const { activeSpaceId } = useSpace();
  const chosen = useSyncExternalStore(onAddingSpaceChange, addingSpaceChoice, () => undefined);
  return chosen ?? activeSpaceId;
}

type Option = { id: string; name: string };

function Notice({
  active,
  roleKnown,
  usable,
  choices,
}: {
  active: Option | null;
  roleKnown: boolean;
  usable: boolean;
  choices: Option[];
}) {
  if (!active) return <p>Choose the Space this channel is added to.</p>;
  if (roleKnown && !usable) {
    return (
      <p>
        {choices.length > 0
          ? `You cannot add channels to the ${active.name} Space. Choose another Space.`
          : 'You cannot add channels in any of your Spaces. Ask a Space Admin to make you an operator.'}
      </p>
    );
  }
  return (
    <p>
      Adding to the <strong className="text-slate-800">{active.name}</strong> Space.
    </p>
  );
}

function SpacePicker({ choices, value, onPick }: { choices: Option[]; value: string; onPick: (id: string) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex items-center gap-2">
      <span>Space</span>
      <select
        id={id}
        value={value}
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="rounded-lg px-2 py-1 bg-white border border-slate-300 text-slate-900"
      >
        {value === '' && <option value="">Choose a Space…</option>}
        {choices.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Says which Space a new channel is added to, and lets the person pick another Space they can add channels to. */
export default function AddingToSpace() {
  const { spacesLoaded, joinedSpaces, activeSpaceId, activeSpace } = useSpace();
  const addingTo = useAddingSpaceId();
  const orgRole = useOrgRole();
  useEffect(() => () => setAddingSpace(undefined), []);
  if (!spacesLoaded) return null;
  const roleKnown = orgRole !== undefined;
  const choices = roleKnown ? joinedSpaces.filter((s) => canRunSpace(orgRole, s.myRole)) : [];
  const usable = choices.some((s) => s.id === addingTo);
  const showPicker = choices.length > 1 || (choices.length === 1 && !usable);
  const target = joinedSpaces.find((s) => s.id === addingTo) ?? (addingTo === activeSpaceId ? activeSpace : null);
  return (
    <div className="text-sm text-slate-600 space-y-1">
      <Notice active={target} roleKnown={roleKnown} usable={usable} choices={choices} />
      {showPicker && <SpacePicker choices={choices} value={usable ? (addingTo ?? '') : ''} onPick={setAddingSpace} />}
    </div>
  );
}
