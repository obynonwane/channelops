'use client';

import { useEffect, useState } from 'react';
import { auth } from './api';

export function useOrgRole(): string | null | undefined {
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => {});
  }, []);
  return orgRole;
}
