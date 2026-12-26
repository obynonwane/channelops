'use client';

import { useEffect, useState } from 'react';
import { auth } from './api';
import { canRunSpace } from './space-permissions';
import { useSpace } from '../contexts/SpaceContext';

export function useOrgRole(): string | null | undefined {
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => setOrgRole(null));
  }, []);
  return orgRole;
}

/** Whether the person may run the active Space day to day (the people the api lets change a channel's Live or Test setting). */
export function useCanRunActiveSpace(): boolean {
  const { activeSpace } = useSpace();
  return canRunSpace(useOrgRole(), activeSpace?.myRole);
}

/** Whether the person may run one given Space, and whether that answer is final (the profile and the person's Spaces have both loaded). */
export function useRunRights(spaceId: string | null | undefined): { canRun: boolean; ready: boolean } {
  const { joinedSpaces, spacesLoaded } = useSpace();
  const orgRole = useOrgRole();
  const myRole = joinedSpaces.find((s) => s.id === spaceId)?.myRole;
  return { canRun: canRunSpace(orgRole, myRole), ready: orgRole !== undefined && spacesLoaded };
}
