import { z } from 'zod';
import {
  deleteAudience as deleteAudienceRow,
  ensureAudience,
  getAudience,
  insertAudience,
  PICK_AUDIENCE,
  renameAudience as renameAudienceRow,
  channelHasAudience,
  setChannelAudiences,
} from '../repositories/audiences.js';
import { assignLooseChannelsToOnlySpace, getChannel, listChannelSpaceIds } from '../repositories/channels.js';
import type { Db, DbOrTx } from '../db/index.js';
import { resolveAddSpace, type Caller } from '../lib/space-access.js';
import type { ChannelEnv } from '../types/index.js';

export const audienceNameSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, 'Give the audience a name.').max(60, 'Keep the name to 60 characters or fewer.'));

const audienceNamesField = z.array(audienceNameSchema, { error: PICK_AUDIENCE });
export const audiencesField = audienceNamesField.min(1, PICK_AUDIENCE);
export const channelEnvField = z.enum(['live', 'test']);

/** Live or Test, and the audiences a live channel needs (ADR 0032). Wrap the object that spreads these in `audienceRule`. */
export const envAndAudienceFields = {
  env: channelEnvField.default('live'),
  audiences: audienceNamesField.default([]),
  spaceId: z.string().uuid().optional(),
  audiencesByChannel: z.record(z.string(), audiencesField).optional(),
};

export const audienceRule = <T extends z.ZodType<{ env: ChannelEnv; audiences: string[] }>>(schema: T) =>
  schema.refine((body) => body.env === 'test' || body.audiences.length > 0, {
    message: PICK_AUDIENCE,
    path: ['audiences'],
  });

export type AudienceChoice = {
  ids: string[];
  byChannel: Map<string, string[]>;
  env?: ChannelEnv;
  spaceId: string;
  assignedBy: string;
};

export function audienceIdsFor(choice: AudienceChoice, externalId: string): string[] {
  return choice.byChannel.get(externalId) ?? choice.ids;
}

export const NAME_TAKEN = 'You already have an audience with that name.';

export type InSpace = { orgId: string; spaceId: string };

export async function createAudience(db: DbOrTx, where: InSpace, userId: string, name: string) {
  return (await insertAudience(db, where, name, userId)) ?? 'exists';
}

export async function renameAudience(db: DbOrTx, orgId: string, id: string, name: string) {
  if (!(await getAudience(db, orgId, id))) return 'not_found';
  return (await renameAudienceRow(db, orgId, id, name)) ? 'ok' : 'exists';
}

export async function removeAudience(db: DbOrTx, orgId: string, id: string) {
  return deleteAudienceRow(db, orgId, id);
}

/** Audiences by name in one Space for an add-channel request: names that do not exist there yet are created. */
export async function resolveAudiences(db: DbOrTx, where: InSpace, userId: string | null, names: string[]) {
  const unique = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()];
  const found = [];
  for (const name of unique) found.push(await ensureAudience(db, where, name, userId));
  return found;
}

/** Changes the channel's audiences in one Space. Only a test channel may be left with no audience (ADR 0032). */
export async function changeChannelAudiences(db: Db, where: InSpace, channelId: string, audienceIds: string[]) {
  const ids = [...new Set(audienceIds)];
  await assignLooseChannelsToOnlySpace(db, where.orgId, where.spaceId);
  const channel = await getChannel(db, where.orgId, channelId);
  if (!channel || !(await listChannelSpaceIds(db, channelId)).includes(where.spaceId)) return 'not_found' as const;
  if (ids.length === 0 && channel.env !== 'test') return 'needs_audience' as const;
  return (await setChannelAudiences(db, where, channelId, ids)) ? ('ok' as const) : ('not_found' as const);
}

export type ChoiceRequest =
  { ok: true; choice: AudienceChoice } | { ok: false; error: string; status: 400 | 403 | 404 };

/** The Space an import request goes into and the audiences it names there, with any per-channel overrides, created when new. */
export async function resolveAudienceChoice(
  db: Db,
  caller: Caller,
  body: {
    audiences: string[];
    audiencesByChannel?: Record<string, string[]> | undefined;
    env?: ChannelEnv;
    spaceId?: string | undefined;
  },
): Promise<ChoiceRequest> {
  const space = await resolveAddSpace(db, caller, body.spaceId);
  if ('error' in space) return { ok: false, error: space.error, status: space.status };
  const where = { orgId: caller.orgId, spaceId: space.spaceId };
  const resolved = new Map<string, string>();
  const idsOf = async (names: string[]) => {
    const missing = names.filter((n) => !resolved.has(n.trim().toLowerCase()));
    for (const a of await resolveAudiences(db, where, caller.userId, missing)) resolved.set(a.name.toLowerCase(), a.id);
    return [...new Set(names.map((n) => resolved.get(n.trim().toLowerCase())!))];
  };
  const ids = await idsOf(body.audiences);
  const byChannel = new Map<string, string[]>();
  for (const [externalId, names] of Object.entries(body.audiencesByChannel ?? {})) {
    byChannel.set(externalId, await idsOf(names));
  }
  return {
    ok: true,
    choice: { ids, byChannel, env: body.env ?? 'live', spaceId: space.spaceId, assignedBy: caller.userId },
  };
}

/** Whether putting a channel into a Space needs audiences: a live channel with none there must be given some. */
export async function needsAudienceIn(db: Db, where: InSpace, channelId: string, names: string[]) {
  const channel = await getChannel(db, where.orgId, channelId);
  if (!channel || channel.env !== 'live' || (await channelHasAudience(db, where.orgId, channelId, where.spaceId)))
    return 'none';
  return names.length === 0 ? 'refuse' : 'give';
}

export async function giveAudiencesByName(
  db: Db,
  where: InSpace,
  userId: string,
  channelId: string,
  names: string[],
): Promise<void> {
  const ids = (await resolveAudiences(db, where, userId, names)).map((a) => a.id);
  await setChannelAudiences(db, where, channelId, ids);
}

export type AddPlacement = { spaceId: string; assignedBy: string; audienceIds: string[] };
export type AddRequest = { ok: true; placement: AddPlacement } | { ok: false; error: string; status: 400 | 403 | 404 };

/** The Space an add-channel request goes into and its audiences by name there; or the plain-language reason it cannot. */
export async function resolveAddRequest(
  db: Db,
  caller: Caller,
  body: { spaceId?: string | undefined; audiences: string[] },
): Promise<AddRequest> {
  const space = await resolveAddSpace(db, caller, body.spaceId);
  if ('error' in space) return { ok: false, error: space.error, status: space.status };
  const found = await resolveAudiences(
    db,
    { orgId: caller.orgId, spaceId: space.spaceId },
    caller.userId,
    body.audiences,
  );
  return {
    ok: true,
    placement: { spaceId: space.spaceId, assignedBy: caller.userId, audienceIds: found.map((a) => a.id) },
  };
}
