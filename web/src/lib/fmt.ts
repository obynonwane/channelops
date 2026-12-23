/** Format an ISO date string as "Jan 5, 2025" */
export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Format an ISO datetime string as "Jan 5, 02:30 PM". Returns "—" for null/undefined. */
export function fmtDatetime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** A schedule or deadline with its zone, in the viewer's own zone unless a zone is given: "Jan 5, 02:30 PM GMT+1". Returns "—" for null/undefined. */
export function fmtDatetimeZone(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    ...(timeZone && { timeZone }),
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}
