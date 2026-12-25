'use client';

import { useEffect, useState } from 'react';
import { auth } from './api';
import { canRunSpace } from './space-permissions';
import { useSpace } from '../contexts/SpaceContext';

/** Whether the person may run the active Space day to day (the people the api lets change a channel's Live or Test setting). */
export function useCanRunActiveSpace(): boolean {
  const { activeSpace } = useSpace();
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => setOrgRole(null));
  }, []);
  return canRunSpace(orgRole, activeSpace?.myRole);
}

/** Whether the person may run one given Space (the Space a partner or a channel belongs to), not only the active one. */
export function useCanRunSpace(spaceId: string | null | undefined): boolean {
  const { joinedSpaces } = useSpace();
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => setOrgRole(null));
  }, []);
  return canRunSpace(orgRole, joinedSpaces.find((s) => s.id === spaceId)?.myRole);
}
