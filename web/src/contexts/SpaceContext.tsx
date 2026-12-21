'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { spaces as spacesApi, type Space } from '../lib/api';
import { ACTIVE_SPACE_KEY, recordRecentSpace } from '../lib/recent-spaces';

const LS_KEY = ACTIVE_SPACE_KEY;

type SpaceCtx = {
  activeSpaceId: string | null;
  activeSpace: Space | null;
  joinedSpaces: Space[];
  showSpaces: boolean;
  setActiveSpaceId: (id: string) => void;
  refresh: () => Promise<void>;
};

const SpaceContext = createContext<SpaceCtx>({
  activeSpaceId: null,
  activeSpace: null,
  joinedSpaces: [],
  showSpaces: false,
  setActiveSpaceId: () => {},
  refresh: async () => {},
});

export function SpaceProvider({ children }: { children: ReactNode }) {
  const [joinedSpaces, setJoinedSpaces] = useState<Space[]>([]);
  const [showSpaces, setShowSpaces] = useState(false);
  const [activeSpaceId, setActiveSpaceIdState] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { spaces, activeSpaceCount } = await spacesApi.list();
      setShowSpaces((activeSpaceCount ?? 2) >= 2);
      setJoinedSpaces(spaces);
      const stored = typeof window !== 'undefined' ? localStorage.getItem(LS_KEY) : null;
      const valid = stored && spaces.find((s) => s.id === stored);
      setActiveSpaceIdState(valid ? stored : (spaces[0]?.id ?? null));
    } catch {
      setShowSpaces(true);
    }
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
      value={{ activeSpaceId, activeSpace, joinedSpaces, showSpaces, setActiveSpaceId, refresh: load }}
    >
      {children}
    </SpaceContext.Provider>
  );
}

export function useSpace() {
  return useContext(SpaceContext);
}
