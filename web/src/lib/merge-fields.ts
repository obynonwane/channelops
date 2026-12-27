export type FieldSource = {
  source: 'receiver_field' | 'receiver_name' | 'message_value' | 'as_written';
  value?: string | undefined;
};
export type FieldSources = Record<string, FieldSource>;

export interface FillContext {
  sources: FieldSources;
  receiver: { name: string; fields: Record<string, string> };
  platform: string;
  legacy: Record<string, string>;
  spaceFields: ReadonlySet<string>;
}

const MAX_VALUE_LENGTH = 1000;
const FIELD = /\{\{\s*([A-Za-z0-9_]{1,50})\s*(?:\|([^}\n]{0,200}))?\}\}/g;
export const LEGACY_NAMES = new Set(['partner_name', 'org_name', 'sender_name', 'space_name', 'deadline']);
const ESCAPED_PLATFORMS = new Set(['slack', 'telegram']);

/** The names a message uses, in order of first use, lower case, each with the fallback of its first use. */
export function findFields(text: string): Array<{ name: string; fallback: string | null }> {
  const seen = new Map<string, string | null>();
  for (const m of text.matchAll(FIELD)) {
    const name = (m[1] ?? '').toLowerCase();
    if (!seen.has(name)) seen.set(name, m[2] ?? null);
  }
  return [...seen].map(([name, fallback]) => ({ name, fallback }));
}

function entities(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** One line, at most 1000 characters, and escaped for the platforms that read markup in the text. A fallback is written in the message, which the renderer has already escaped. */
function clean(value: string, platform: string, escape: boolean): string {
  const oneLine = value
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .trim()
    .slice(0, MAX_VALUE_LENGTH);
  return escape && ESCAPED_PLATFORMS.has(platform) ? entities(oneLine) : oneLine;
}

function chosenValue(chosen: FieldSource, name: string, receiver: FillContext['receiver']): string | null | undefined {
  switch (chosen.source) {
    case 'as_written':
      return undefined;
    case 'receiver_name':
      return receiver.name;
    case 'message_value':
      return chosen.value ?? '';
    default:
      return receiver.fields[name] ?? null;
  }
}

function valueFor(name: string, ctx: FillContext): string | null | undefined {
  const chosen = ctx.sources[name];
  if (chosen) return chosenValue(chosen, name, ctx.receiver);
  if (LEGACY_NAMES.has(name)) return ctx.legacy[name] ?? '';
  return ctx.spaceFields.has(name) ? (ctx.receiver.fields[name] ?? null) : undefined;
}

/**
 * Fills each `{{name}}` or `{{name|fallback}}` for one receiver. A name with no source, no legacy meaning and no saved field of
 * that name, or marked "as written", is left exactly as typed. Everything else is replaced, never left as braces.
 * tools/fixtures/merge-field-cases.json holds the cases; the api and worker copies run the same ones.
 */
export function fillFields(text: string, ctx: FillContext): string {
  return text.replace(FIELD, (whole, rawName: string, fallback: string | undefined) => {
    const value = valueFor(rawName.toLowerCase(), ctx);
    if (value === undefined) return whole;
    const given = value !== null && value.trim() !== '';
    return clean(given ? value : (fallback ?? ''), ctx.platform, given);
  });
}
