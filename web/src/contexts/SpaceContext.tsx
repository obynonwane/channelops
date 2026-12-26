'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { spaces as spacesApi, type Space } from '../lib/api';
import { ACTIVE_SPACE_KEY, forgetActiveSpace, recordRecentSpace, rememberActiveSpace } from '../lib/recent-spaces';

const LS_KEY = ACTIVE_SPACE_KEY;

type SpaceCtx = {
  activeSpaceId: string | null;
  activeSpace: Space | null;
  joinedSpaces: Space[];
  showSpaces: boolean;
  spacesLoaded: boolean;
  setActiveSpaceId: (id: string) => void;
  refresh: () => Promise<void>;
};

const SpaceContext = createContext<SpaceCtx>({
  activeSpaceId: null,
  activeSpace: null,
  joinedSpaces: [],
  showSpaces: false,
  spacesLoaded: false,
  setActiveSpaceId: () => {},
  refresh: async () => {},
});

export function SpaceProvider({ children }: { children: ReactNode }) {
  const [joinedSpaces, setJoinedSpaces] = useState<Space[]>([]);
  const [showSpaces, setShowSpaces] = useState(false);
  const [spacesLoaded, setSpacesLoaded] = useState(false);
  const [activeSpaceId, setActiveSpaceIdState] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { spaces, activeSpaceCount } = await spacesApi.list();
      setShowSpaces((activeSpaceCount ?? 2) >= 2);
      setJoinedSpaces(spaces);
      const stored = typeof window !== 'undefined' ? localStorage.getItem(LS_KEY) : null;
      const valid = stored && spaces.find((s) => s.id === stored);
      const chosen = valid ? stored : (spaces[0]?.id ?? null);
      if (chosen && chosen !== stored) rememberActiveSpace(chosen);
      setActiveSpaceIdState(chosen);
    } catch {
      setShowSpaces(true);
      forgetActiveSpace();
    }
    setSpacesLoaded(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setActiveSpaceId = useCallback((id: string) => {
    setActiveSpaceIdState(id);
    recordRecentSpace(id);
    try {
      localStorage.setItem(LS_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  const activeSpace = joinedSpaces.find((s) => s.id === activeSpaceId) ?? null;

  return (
    <SpaceContext.Provider
      value={{ activeSpaceId, activeSpace, joinedSpaces, showSpaces, spacesLoaded, setActiveSpaceId, refresh: load }}
    >
      {children}
    </SpaceContext.Provider>
  );
}

export function useSpace() {
  return useContext(SpaceContext);
}
