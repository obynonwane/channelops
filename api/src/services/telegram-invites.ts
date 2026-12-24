import type { ChannelEnv } from '../types/index.js';
import { randomUUID } from 'node:crypto';

// Invite sessions are in-memory with a 24-hour TTL (PRD).

export interface InviteSession {
  orgId: string;
  spaceId: string | null;
  expiresAt: number;
  notifyEmail: string | null;
  createdBy: string | null;
  audienceIds: string[];
  env?: ChannelEnv;
  detectedChannelId?: string; // set when the group is auto-registered
}

const inviteSessions = new Map<string, InviteSession>();

// Prune expired sessions every 10 minutes.
setInterval(() => {
  const now = Date.now();
  for (const [code, session] of inviteSessions) {
    if (now > session.expiresAt) inviteSessions.delete(code);
  }
}, 10 * 60_000);

export function createInviteSession(
  orgId: string,
  spaceId: string | null,
  notifyEmail: string | null = null,
  createdBy: string | null = null,
  audienceIds: string[] = [],
): string {
  const code = randomUUID().replace(/-/g, '').slice(0, 16); // short alphanumeric
  inviteSessions.set(code, {
    orgId,
    spaceId,
    expiresAt: Date.now() + 24 * 60 * 60_000,
    notifyEmail,
    createdBy,
    audienceIds,
  });
  return code;
}

export function getInviteSession(code: string): InviteSession | undefined {
  const session = inviteSessions.get(code);
  if (!session) return undefined;
  if (Date.now() > session.expiresAt) {
    inviteSessions.delete(code);
    return undefined;
  }
  return session;
}

export function markSessionDetected(code: string, channelId: string): void {
  const session = inviteSessions.get(code);
  if (session) session.detectedChannelId = channelId;
}

/** A test invite registers its group as a test channel, with no audience. */
export function markInviteAsTest(code: string): void {
  const session = inviteSessions.get(code);
  if (session) session.env = 'test';
}
