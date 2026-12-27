/** Places in a rendered email that each recipient fills in with their own link. */
export const MARKERS = {
  unsubscribe: '%%UNSUBSCRIBE_URL%%',
  confirm: '%%CONFIRM_URL%%',
  extend: '%%EXTEND_URL%%',
} as const;

type Values = Partial<Record<keyof typeof MARKERS, string>>;

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Puts each recipient's links into a rendered email. `html` escapes them for an attribute; plain text keeps them as they are. */
export function fillMarkers(rendered: string, values: Values, kind: 'html' | 'text'): string {
  let out = rendered;
  for (const key of Object.keys(MARKERS) as (keyof typeof MARKERS)[]) {
    const value = values[key];
    if (value !== undefined) out = out.split(MARKERS[key]).join(kind === 'html' ? escapeAttribute(value) : value);
  }
  return out;
}
