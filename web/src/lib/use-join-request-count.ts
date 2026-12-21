import { useEffect, useState } from 'react';
import { spaces as api, type JoinRequest } from './api';

/** Requests to join that this person can answer, across their Spaces. Empty when there are none or the check fails. */
export const JOIN_REQUESTS_CHANGED = 'channelops:join-requests-changed';

export function useJoinRequests(): JoinRequest[] {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .allJoinRequests()
        .then((r) => !cancelled && setRequests(r.requests))
        .catch(() => {});
    void load();
    window.addEventListener(JOIN_REQUESTS_CHANGED, load);
    return () => {
      cancelled = true;
      window.removeEventListener(JOIN_REQUESTS_CHANGED, load);
    };
  }, []);
  return requests;
}
