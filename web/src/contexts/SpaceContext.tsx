'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { spaces as spacesApi, type Space } from '../lib/api';

const LS_KEY = 'channelops_active_space';

type SpaceCtx = {
  activeSpaceId: string | null;
  activeSpace: Space | null;
  joinedSpaces: Space[];
  setActiveSpaceId: (id: string) => void;
  refresh: () => Promise<void>;
};

const SpaceContext = createContext<SpaceCtx>({
  activeSpaceId: null,
  activeSpace: null,
  joinedSpaces: [],
  setActiveSpaceId: () => {},
  refresh: async () => {},
});

export function SpaceProvider({ children }: { children: ReactNode }) {
  const [joinedSpaces, setJoinedSpaces] = useState<Space[]>([]);
  const [activeSpaceId, setActiveSpaceIdState] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { spaces } = await spacesApi.list();
      setJoinedSpaces(spaces);
      const stored = typeof window !== 'undefined' ? localStorage.getItem(LS_KEY) : null;
      const valid = stored && spaces.find((s) => s.id === stored);
      setActiveSpaceIdState(valid ? stored : (spaces[0]?.id ?? null));
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setActiveSpaceId = useCallback((id: string) => {
    setActiveSpaceIdState(id);
    try {
      localStorage.setItem(LS_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  const activeSpace = joinedSpaces.find((s) => s.id === activeSpaceId) ?? null;

  return (
    <SpaceContext.Provider value={{ activeSpaceId, activeSpace, joinedSpaces, setActiveSpaceId, refresh: load }}>
      {children}
    </SpaceContext.Provider>
  );
}

export function useSpace() {
  return useContext(SpaceContext);
}
