/** Places in a rendered email that each recipient's own values go: their links, the subject and the body after fields are filled. */
export const MARKERS = {
  unsubscribe: '%%UNSUBSCRIBE_URL%%',
  confirm: '%%CONFIRM_URL%%',
  extend: '%%EXTEND_URL%%',
  subject: '%%SUBJECT%%',
  orgName: '%%ORG_NAME%%',
  body: '%%BODY%%',
} as const;

type Values = Partial<Record<keyof typeof MARKERS, string | undefined>>;

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const byMarker = new Map<string, keyof typeof MARKERS>(
  (Object.keys(MARKERS) as (keyof typeof MARKERS)[]).map((key) => [MARKERS[key], key]),
);
const anyMarker = new RegExp([...byMarker.keys()].join('|'), 'g');

/**
 * Puts one recipient's values into a rendered email in a single pass, so a value that looks like a marker is never
 * filled again. In `html` every value is escaped except `body`, which is HTML the caller has already escaped; plain
 * text keeps them as they are.
 */
export function fillMarkers(rendered: string, values: Values, kind: 'html' | 'text'): string {
  return rendered.replace(anyMarker, (marker) => {
    const key = byMarker.get(marker)!;
    const value = values[key];
    if (value === undefined) return marker;
    return kind === 'html' && key !== 'body' ? escapeAttribute(value) : value;
  });
}
