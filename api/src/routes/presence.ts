import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { eq } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

type PresenceUser = {
  userId: string;
  name: string;
  initials: string;
  color: string;
  lastSeen: number;
};

type SseStream = { writeSSE: (event: { data: string }) => Promise<void>; onAbort: (fn: () => void) => void };

const COLORS = ['#C84000', '#2563EB', '#16A34A', '#7C3AED', '#EA580C', '#0891B2'];

function userColor(userId: string): string {
  const hash = userId.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return COLORS[hash % COLORS.length] ?? COLORS[0]!;
}

function userInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

// in-memory state — fine for single-instance; Redis-backed later if needed
const presenceStore = new Map<string, Map<string, PresenceUser>>();
const sseStreams = new Map<string, Set<{ stream: SseStream; userId: string }>>();

function broadcastPresence(announcementId: string): void {
  const room = presenceStore.get(announcementId);
  const connections = sseStreams.get(announcementId);
  if (!connections) return;
  const presenceUsers = room
    ? [...room.values()].map((u) => ({ userId: u.userId, name: u.name, initials: u.initials, color: u.color }))
    : [];
  const payload = JSON.stringify({ type: 'presence', users: presenceUsers });
  for (const entry of connections) {
    entry.stream.writeSSE({ data: payload }).catch(() => {
      // Write failed — connection is dead; prune it now
      connections.delete(entry);
      presenceStore.get(announcementId)?.delete(entry.userId);
    });
  }
  if (connections.size === 0) sseStreams.delete(announcementId);
}

// Evict users who haven't sent a heartbeat in 45 seconds; prune empty maps
setInterval(() => {
  const cutoff = Date.now() - 45_000;
  for (const [announcementId, room] of presenceStore.entries()) {
    let changed = false;
    for (const [userId, user] of room.entries()) {
      if (user.lastSeen < cutoff) {
        room.delete(userId);
        changed = true;
      }
    }
    if (changed) broadcastPresence(announcementId);
    if (room.size === 0) presenceStore.delete(announcementId);
  }
  // Prune sseStreams entries for rooms that no longer exist
  for (const [announcementId, streams] of sseStreams.entries()) {
    if (streams.size === 0) sseStreams.delete(announcementId);
  }
}, 15_000);

export const presenceRoute = new Hono<HonoEnv>();
presenceRoute.use('*', orgContext);

// POST /api/presence/join
presenceRoute.post('/join', async (c) => {
  const userId = c.get('userId');
  const db = getDb();
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const name = user?.name ?? 'Team member';
  const body = await c.req.json<{ announcementId?: string }>();
  const { announcementId } = body;
  if (!announcementId) return c.json({ error: 'announcementId required' }, 400);

  if (!presenceStore.has(announcementId)) presenceStore.set(announcementId, new Map());
  presenceStore.get(announcementId)!.set(userId, {
    userId,
    name,
    initials: userInitials(name),
    color: userColor(userId),
    lastSeen: Date.now(),
  });

  broadcastPresence(announcementId);
  return c.json({ ok: true });
});

// POST /api/presence/leave
presenceRoute.post('/leave', async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<{ announcementId?: string }>();
  const { announcementId } = body;
  if (announcementId) {
    presenceStore.get(announcementId)?.delete(userId);
    broadcastPresence(announcementId);
  }
  return c.json({ ok: true });
});

// POST /api/presence/heartbeat
presenceRoute.post('/heartbeat', async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<{ announcementId?: string }>();
  const { announcementId } = body;
  if (announcementId) {
    const user = presenceStore.get(announcementId)?.get(userId);
    if (user) user.lastSeen = Date.now();
  }
  return c.json({ ok: true });
});

// GET /api/presence/:announcementId/stream — SSE
presenceRoute.get('/:announcementId/stream', async (c) => {
  const userId = c.get('userId');
  const announcementId = c.req.param('announcementId');

  return streamSSE(c, async (stream) => {
    const entry = { stream: stream as unknown as SseStream, userId };
    if (!sseStreams.has(announcementId)) sseStreams.set(announcementId, new Set());
    sseStreams.get(announcementId)!.add(entry);

    // Send current state immediately
    const room = presenceStore.get(announcementId);
    const presenceUsers = room
      ? [...room.values()].map((u) => ({ userId: u.userId, name: u.name, initials: u.initials, color: u.color }))
      : [];
    await stream.writeSSE({ data: JSON.stringify({ type: 'presence', users: presenceUsers }) });

    // Keep-alive ping every 20 seconds
    const ping = setInterval(() => {
      stream.writeSSE({ data: '{"type":"ping"}' }).catch(() => clearInterval(ping));
    }, 20_000);

    // Hold connection open; clean up when the client disconnects
    await new Promise<void>((resolve) => {
      (stream as unknown as SseStream).onAbort(() => {
        clearInterval(ping);
        sseStreams.get(announcementId)?.delete(entry);
        presenceStore.get(announcementId)?.delete(userId);
        broadcastPresence(announcementId);
        resolve();
      });
    });
  });
});
