import { useEffect, useState } from 'react';
import { spaces as api, type JoinRequest } from './api';

/** Requests to join that this person can answer, across their Spaces. Empty when there are none or the check fails. */
export function useJoinRequests(): JoinRequest[] {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  useEffect(() => {
    let cancelled = false;
    api
      .allJoinRequests()
      .then((r) => !cancelled && setRequests(r.requests))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return requests;
}
