import { useSyncExternalStore } from 'react';
import { useSpace } from '../contexts/SpaceContext';
import { addingSpaceChoice, onAddingSpaceChange } from './recent-spaces';

/** The Space a channel is added to: the one chosen in the form, else the active one. */
export function useAddingSpaceId(): string | null {
  const { activeSpaceId } = useSpace();
  const chosen = useSyncExternalStore(onAddingSpaceChange, addingSpaceChoice, () => undefined);
  return chosen ?? activeSpaceId;
}
