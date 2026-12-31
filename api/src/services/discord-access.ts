/** Works out whether the bot can post in a Discord channel, using Discord's permission rules. */

const ADMINISTRATOR = 1n << 3n;
const VIEW_CHANNEL = 1n << 10n;
const SEND_MESSAGES = 1n << 11n;
const CREATE_PUBLIC_THREADS = 1n << 35n;

export interface Overwrite {
  id: string;
  allow: bigint;
  deny: bigint;
}

export interface BotAccess {
  guildId: string;
  botId: string;
  botRoleIds: ReadonlySet<string>;
  rolePermissions: ReadonlyMap<string, bigint>;
}

function big(value: unknown): bigint {
  try {
    return BigInt(String(value ?? '0'));
  } catch {
    return 0n;
  }
}

export function parseOverwrites(raw: unknown): Overwrite[] {
  if (!Array.isArray(raw)) return [];
  const out: Overwrite[] = [];
  for (const o of raw) {
    const item = (o ?? {}) as Record<string, unknown>;
    if (typeof item['id'] === 'string')
      out.push({ id: item['id'], allow: big(item['allow']), deny: big(item['deny']) });
  }
  return out;
}

function basePermissions(access: BotAccess): bigint {
  let perms = access.rolePermissions.get(access.guildId) ?? 0n;
  for (const id of access.botRoleIds) perms |= access.rolePermissions.get(id) ?? 0n;
  return perms;
}

function permissionsIn(access: BotAccess, overwrites: Overwrite[]): bigint {
  let perms = basePermissions(access);
  if (perms & ADMINISTRATOR) return perms;
  const everyone = overwrites.find((o) => o.id === access.guildId);
  if (everyone) perms = (perms & ~everyone.deny) | everyone.allow;
  let deny = 0n;
  let allow = 0n;
  for (const o of overwrites) {
    if (access.botRoleIds.has(o.id)) {
      deny |= o.deny;
      allow |= o.allow;
    }
  }
  perms = (perms & ~deny) | allow;
  const own = overwrites.find((o) => o.id === access.botId);
  if (own) perms = (perms & ~own.deny) | own.allow;
  return perms;
}

/** Forum and media channels are posted to by creating a post, which also needs Create Public Threads. */
export function botCanPost(access: BotAccess, overwrites: Overwrite[], kind: string): boolean {
  const perms = permissionsIn(access, overwrites);
  if (perms & ADMINISTRATOR) return true;
  let need = VIEW_CHANNEL | SEND_MESSAGES;
  if (kind === 'forum' || kind === 'media') need |= CREATE_PUBLIC_THREADS;
  return (perms & need) === need;
}

export function parseRolePermissions(raw: unknown): Map<string, bigint> | null {
  if (!Array.isArray(raw)) return null;
  const out = new Map<string, bigint>();
  for (const r of raw) {
    const item = (r ?? {}) as Record<string, unknown>;
    if (typeof item['id'] !== 'string') return null;
    out.set(item['id'], big(item['permissions']));
  }
  return out;
}
