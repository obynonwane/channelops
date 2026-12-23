const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const ZONE_KEY = 'channelops.timeZone';
const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}

/** The clock in `zone` at instant `ms`, read as if it were UTC. */
function wallAsUtc(ms: number, zone: string): number {
  const p: Record<string, number> = {};
  for (const part of formatter(zone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return Date.UTC(p['year']!, p['month']! - 1, p['day'], p['hour'], p['minute'], p['second']);
}

function offsetMs(ms: number, zone: string): number {
  return wallAsUtc(ms, zone) - Math.floor(ms / 1000) * 1000;
}

export function isValidZone(zone: string): boolean {
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}

export type ZonedResult = { iso: string; movedForward: boolean };

/**
 * A wall-clock time (`YYYY-MM-DDTHH:mm`) in a zone, as a UTC instant. An hour the clocks skip moves forward
 * to the next valid time, and an hour that happens twice uses the first. Null when the text is not a time.
 */
export function zonedToUtc(wall: string, zone: string): ZonedResult | null {
  const m = WALL.exec(wall);
  if (!m || !isValidZone(zone)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  if (new Date(asUtc).getUTCMonth() !== mo - 1 || h > 23 || mi > 59) return null;

  const before = offsetMs(asUtc - DAY_MS, zone);
  const after = offsetMs(asUtc + DAY_MS, zone);
  const candidates = [...new Set([asUtc - before, asUtc - after])].filter((utc) => wallAsUtc(utc, zone) === asUtc);
  if (candidates.length > 0) return { iso: new Date(Math.min(...candidates)).toISOString(), movedForward: false };
  return { iso: new Date(asUtc - before).toISOString(), movedForward: true };
}

/** A UTC instant as the wall-clock time (`YYYY-MM-DDTHH:mm`) in a zone. Empty when the text is not a time. */
export function utcToZoned(iso: string, zone: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || !isValidZone(zone)) return '';
  return new Date(wallAsUtc(ms, zone)).toISOString().slice(0, 16);
}

export function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function rememberedZone(): string {
  try {
    const saved = window.localStorage.getItem(ZONE_KEY);
    if (saved && isValidZone(saved)) return saved;
  } catch {
    // Storage can be blocked; the browser's zone is the fallback.
  }
  return browserZone();
}

export function rememberZone(zone: string): void {
  try {
    window.localStorage.setItem(ZONE_KEY, zone);
  } catch {
    // Not remembering is harmless.
  }
}

export function allZones(): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [browserZone()];
  return supported.includes('UTC') ? supported : ['UTC', ...supported];
}

/** The zone in words at a moment, for example "Central European Standard Time". */
export function zoneName(zone: string, at: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'long' }).formatToParts(at);
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? zone;
}
