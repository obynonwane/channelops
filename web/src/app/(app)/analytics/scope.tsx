'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSpace } from '../../../contexts/SpaceContext';

const STORAGE_KEY = 'channelops_analytics_all_spaces';

type AnalyticsScope = { allSpaces: boolean; loaded: boolean; setAllSpaces: (value: boolean) => void };

const ScopeContext = createContext<AnalyticsScope>({ allSpaces: false, loaded: true, setAllSpaces: () => {} });

export function AnalyticsScopeProvider({ children }: { children: ReactNode }) {
  const [allSpaces, setAllSpacesState] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setAllSpacesState(localStorage.getItem(STORAGE_KEY) === '1');
    setLoaded(true);
  }, []);

  function setAllSpaces(value: boolean) {
    setAllSpacesState(value);
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  }

  return <ScopeContext.Provider value={{ allSpaces, loaded, setAllSpaces }}>{children}</ScopeContext.Provider>;
}

export function useAnalyticsScopeChoice() {
  return useContext(ScopeContext);
}

/** The Space the analytics pages ask for: the active Space, or none (every Space the person is in) when "All my Spaces" is on. */
export function useAnalyticsScope(): { ready: boolean; spaceId: string | undefined } {
  const { activeSpaceId, showSpaces } = useSpace();
  const { allSpaces, loaded } = useContext(ScopeContext);
  if (!loaded) return { ready: false, spaceId: undefined };
  if (allSpaces && showSpaces) return { ready: true, spaceId: undefined };
  return { ready: Boolean(activeSpaceId), spaceId: activeSpaceId ?? undefined };
}
