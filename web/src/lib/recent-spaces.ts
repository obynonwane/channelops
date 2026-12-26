const KEY = 'channelops_recent_spaces';
const KEEP = 8;

function read(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentSpace(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...read().filter((x) => x !== id)].slice(0, KEEP)));
  } catch {
    /* storage unavailable */
  }
}

export const ACTIVE_SPACE_KEY = 'channelops_active_space';

export function rememberActiveSpace(id: string) {
  try {
    localStorage.setItem(ACTIVE_SPACE_KEY, id);
  } catch {
    /* storage unavailable */
  }
  recordRecentSpace(id);
}

export function forgetActiveSpace() {
  try {
    localStorage.removeItem(ACTIVE_SPACE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function recentFirst<T extends { id: string }>(spaces: T[]): T[] {
  const order = read();
  const rank = (id: string) => {
    const at = order.indexOf(id);
    return at === -1 ? order.length : at;
  };
  return [...spaces].sort((a, b) => rank(a.id) - rank(b.id));
}

export function matchesSpace(space: { name: string; description?: string | null }, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || space.name.toLowerCase().includes(q) || (space.description ?? '').toLowerCase().includes(q);
}

/** The Space the person is working in, which an add-channel or audience request is made for. */
export function activeSpaceId(): string | undefined {
  try {
    return localStorage.getItem(ACTIVE_SPACE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The Space a form starts in: the active one when it is among their Spaces, else the first. */
export function startingSpace(spaces: { id: string }[], activeId: string | undefined): string {
  return (spaces.find((s) => s.id === activeId) ?? spaces[0])?.id ?? '';
}

export function inActiveSpace<T extends object>(body: T): T & { spaceId?: string } {
  const spaceId = activeSpaceId();
  return spaceId ? { ...body, spaceId } : body;
}
