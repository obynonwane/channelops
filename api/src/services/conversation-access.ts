import type { Db } from '../db/index.js';
import { canOperateSpace, canSendInAnySpace, isOrgAdmin, resolveSpaceScope, type Caller } from '../lib/space-access.js';
import { listChannelSpaceIds } from '../repositories/channels.js';
import { getConversation } from '../repositories/conversations.js';

type Conversation = NonNullable<Awaited<ReturnType<typeof getConversation>>>;

export type ConversationAccess =
  { ok: true; conversation: Conversation } | { ok: false; status: 403 | 404; error: string };

export const CONVERSATION_NOT_FOUND = 'Conversation not found';

async function mayChange(db: Db, caller: Caller, channelId: string): Promise<boolean> {
  if (isOrgAdmin(caller.orgRole)) return true;
  const spaceIds = await listChannelSpaceIds(db, channelId);
  if (spaceIds.length === 0) return canSendInAnySpace(db, caller.userId, caller.orgRole);
  for (const spaceId of spaceIds) {
    if (await canOperateSpace(db, caller.userId, caller.orgRole, spaceId)) return true;
  }
  return false;
}

/** A conversation the caller may read, or change and answer when `change` is set: an operator of one of the channel's Spaces (SAAS_PRD.md section 16.3). */
export async function conversationFor(
  db: Db,
  caller: Caller,
  id: string,
  change: boolean,
): Promise<ConversationAccess> {
  const scope = await resolveSpaceScope(db, caller);
  const conversation = scope === undefined ? undefined : await getConversation(db, caller.orgId, id, scope);
  if (!conversation) return { ok: false, status: 404, error: CONVERSATION_NOT_FOUND };
  if (change && !(await mayChange(db, caller, conversation.channelId))) {
    return { ok: false, status: 403, error: 'You need to be an operator in this space to do this.' };
  }
  return { ok: true, conversation };
}
