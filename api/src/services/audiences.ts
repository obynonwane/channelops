import { z } from 'zod';
import {
  deleteAudience as deleteAudienceRow,
  ensureAudience,
  getAudience,
  insertAudience,
  PICK_AUDIENCE,
  renameAudience as renameAudienceRow,
  setChannelAudiences,
} from '../repositories/audiences.js';
import { getChannel } from '../repositories/channels.js';
import type { Db, DbOrTx } from '../db/index.js';

export const audienceNameSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, 'Give the audience a name.').max(60, 'Keep the name to 60 characters or fewer.'));

const audienceNamesField = z.array(audienceNameSchema, { error: PICK_AUDIENCE });
export const audiencesField = audienceNamesField.min(1, PICK_AUDIENCE);
export const channelEnvField = z.enum(['live', 'test']);
export type ChannelEnv = z.infer<typeof channelEnvField>;

/** Live or Test, and the audiences a live channel needs (ADR 0032). Wrap the object that spreads these in `audienceRule`. */
export const envAndAudienceFields = {
  env: channelEnvField.default('live'),
  audiences: audienceNamesField.default([]),
  audiencesByChannel: z.record(z.string(), audiencesField).optional(),
};

export const audienceRule = <T extends z.ZodType<{ env: ChannelEnv; audiences: string[] }>>(schema: T) =>
  schema.refine((body) => body.env === 'test' || body.audiences.length > 0, {
    message: PICK_AUDIENCE,
    path: ['audiences'],
  });

export type AudienceChoice = { ids: string[]; byChannel: Map<string, string[]>; env?: ChannelEnv };

export function audienceIdsFor(choice: AudienceChoice, externalId: string): string[] {
  return choice.byChannel.get(externalId) ?? choice.ids;
}

export const NAME_TAKEN = 'You already have an audience with that name.';

export async function createAudience(db: DbOrTx, orgId: string, userId: string, name: string) {
  return (await insertAudience(db, orgId, name, userId)) ?? 'exists';
}

export async function renameAudience(db: DbOrTx, orgId: string, id: string, name: string) {
  if (!(await getAudience(db, orgId, id))) return 'not_found';
  return (await renameAudienceRow(db, orgId, id, name)) ? 'ok' : 'exists';
}

export async function removeAudience(db: DbOrTx, orgId: string, id: string) {
  return deleteAudienceRow(db, orgId, id);
}

/** Audiences by name for an add-channel request: names that do not exist yet are created. */
export async function resolveAudiences(db: DbOrTx, orgId: string, userId: string | null, names: string[]) {
  const unique = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()];
  const found = [];
  for (const name of unique) found.push(await ensureAudience(db, orgId, name, userId));
  return found;
}

/** Only a test channel may be left with no audience (ADR 0032). */
export async function changeChannelAudiences(db: Db, orgId: string, channelId: string, audienceIds: string[]) {
  const ids = [...new Set(audienceIds)];
  if (ids.length === 0) {
    const channel = await getChannel(db, orgId, channelId);
    if (!channel) return 'not_found' as const;
    if (channel.env !== 'test') return 'needs_audience' as const;
  }
  return (await setChannelAudiences(db, orgId, channelId, ids)) ? ('ok' as const) : ('not_found' as const);
}

/** The audiences an add-channel request names, with any per-channel overrides, created when new. */
export async function resolveAudienceChoice(
  db: DbOrTx,
  orgId: string,
  userId: string | null,
  body: { audiences: string[]; audiencesByChannel?: Record<string, string[]> | undefined; env?: ChannelEnv },
): Promise<AudienceChoice> {
  const resolved = new Map<string, string>();
  const idsOf = async (names: string[]) => {
    const missing = names.filter((n) => !resolved.has(n.trim().toLowerCase()));
    for (const a of await resolveAudiences(db, orgId, userId, missing)) resolved.set(a.name.toLowerCase(), a.id);
    return [...new Set(names.map((n) => resolved.get(n.trim().toLowerCase())!))];
  };
  const ids = await idsOf(body.audiences);
  const byChannel = new Map<string, string[]>();
  for (const [externalId, names] of Object.entries(body.audiencesByChannel ?? {})) {
    byChannel.set(externalId, await idsOf(names));
  }
  return { ids, byChannel, env: body.env ?? 'live' };
}
