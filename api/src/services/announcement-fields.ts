import type { Db } from '../db/index.js';
import type { announcements } from '../db/index.js';
import { LEGACY_NAMES, fillFields, findFields, type FieldSources } from '../lib/merge-fields.js';
import { readFieldDefinitions, readReceiverValues } from '../repositories/merge-fields.js';
import { resolveRecipients } from './announcement-recipients.js';

type Announcement = typeof announcements.$inferSelect;
type Source = 'receiver_field' | 'receiver_name' | 'message_value' | 'as_written' | 'built_in' | null;

const SAMPLES = 3;
const NAMED_MISSING = 5;

export type FieldReport = {
  name: string;
  source: Source;
  fallback: string | null;
  missing: number;
  missingNames: string[];
};

function inferredSource(name: string, sources: FieldSources, saved: ReadonlySet<string>): Source {
  const chosen = sources[name];
  if (chosen) return chosen.source;
  if (LEGACY_NAMES.has(name)) return 'built_in';
  return saved.has(name) ? 'receiver_field' : null;
}

/**
 * The fields a draft's message uses, where each gets its value, and for the receivers it would go to now: how many have no value
 * (and who, up to five) and what a few of them would see. Uses the same fill rule as the send. Built-in names are filled only when
 * sending, so they show no sample value; samples are plain text, without a platform's escaping.
 */
export async function describeFields(db: Db, orgId: string, announcement: Announcement) {
  const used = findFields([announcement.title, announcement.source, announcement.emailSubject ?? ''].join('\n'));
  if (used.length === 0) return { total: 0, fields: [] as FieldReport[], samples: [] };
  const channels = await resolveRecipients(db, orgId, announcement);
  const scope = { orgId, spaceId: announcement.spaceId };
  const definitions = await readFieldDefinitions(db, scope);
  const partnerIds = [...new Set(channels.flatMap((ch) => (ch.partnerId ? [ch.partnerId] : [])))];
  const { names, byPartner } = await readReceiverValues(db, { ...scope, partnerIds, definitions });
  const saved = new Set(definitions.map((d) => d.slug.toLowerCase()));
  const sources = announcement.mergeFields;
  const receivers = channels.map((ch) => {
    const partnerName = ch.partnerId ? names.get(ch.partnerId) : undefined;
    const label = partnerName ?? ch.name;
    const ctx = {
      sources,
      receiver: { name: label, fields: (ch.partnerId ? byPartner.get(ch.partnerId) : undefined) ?? {} },
      platform: 'email',
      legacy: {},
      spaceFields: saved,
    };
    return { label, ctx };
  });
  const valueOf = (name: string, ctx: (typeof receivers)[number]['ctx']) => fillFields(`{{${name}}}`, ctx);
  const fields = used.map(({ name, fallback }): FieldReport => {
    const source = inferredSource(name, sources, saved);
    const checked = source !== null && source !== 'built_in' && source !== 'as_written';
    const lacking = checked ? receivers.filter((r) => valueOf(name, r.ctx) === '') : [];
    return {
      name,
      source,
      fallback,
      missing: lacking.length,
      missingNames: lacking.slice(0, NAMED_MISSING).map((r) => r.label),
    };
  });
  const samples = receivers.slice(0, SAMPLES).map((r) => ({
    label: r.label,
    values: Object.fromEntries(
      used
        .filter(({ name }) => inferredSource(name, sources, saved) !== 'built_in')
        .map(({ name }) => [name, valueOf(name, r.ctx) || null]),
    ),
  }));
  return { total: receivers.length, fields, samples };
}
