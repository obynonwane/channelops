import type { Db } from '../db/index.js';
import { resolveSpaceScope, type Caller } from '../lib/space-access.js';
import { canChangeChannelSetting } from './channel-settings.js';
import { getConversation } from '../repositories/conversations.js';

type Conversation = NonNullable<Awaited<ReturnType<typeof getConversation>>>;

export type ConversationAccess =
  { ok: true; conversation: Conversation } | { ok: false; status: 403 | 404; error: string };

export const CONVERSATION_NOT_FOUND = 'Conversation not found';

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
  if (change && !(await canChangeChannelSetting(db, caller, conversation.channelId))) {
    return { ok: false, status: 403, error: 'Only people who can send in this Space can do this.' };
  }
  return { ok: true, conversation };
}
