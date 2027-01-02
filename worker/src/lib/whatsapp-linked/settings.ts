import { inArray } from 'drizzle-orm';
import { systemSettings } from '../../db/index.js';
import type { createDb } from '../../db/client.js';

type Db = ReturnType<typeof createDb>;
export type SettingRow = { key: string; value: string };

export type LinkedSettings = {
  enabled: boolean;
  defaultDailyCap: number;
  warmupDays: number;
  warmupDailyCap: number;
  burstSize: number;
  burstWindowMinutes: number;
  cooldownMinSeconds: number;
  cooldownMaxSeconds: number;
  pauseMinSeconds: number;
  pauseMaxSeconds: number;
  typingEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timeZone: string;
  breakerErrors: number;
  breakerWindowMinutes: number;
  breakerOpenMinutes: number;
  inactivityDays: number;
  heldMaxDays: number;
  mediaImageMb: number;
  mediaVideoMb: number;
  mediaAudioMb: number;
  mediaDocumentMb: number;
};

const NUMBER_SETTINGS = {
  defaultDailyCap: ['default_daily_cap', 50],
  warmupDays: ['warmup_days', 7],
  warmupDailyCap: ['warmup_daily_cap', 20],
  burstSize: ['burst_size', 15],
  burstWindowMinutes: ['burst_window_minutes', 15],
  cooldownMinSeconds: ['cooldown_min_seconds', 120],
  cooldownMaxSeconds: ['cooldown_max_seconds', 300],
  pauseMinSeconds: ['pause_min_seconds', 3],
  pauseMaxSeconds: ['pause_max_seconds', 10],
  breakerErrors: ['breaker_errors', 3],
  breakerWindowMinutes: ['breaker_window_minutes', 10],
  breakerOpenMinutes: ['breaker_open_minutes', 45],
  inactivityDays: ['inactivity_days', 10],
  heldMaxDays: ['held_max_days', 7],
  mediaImageMb: ['media_image_mb', 16],
  mediaVideoMb: ['media_video_mb', 64],
  mediaAudioMb: ['media_audio_mb', 16],
  mediaDocumentMb: ['media_document_mb', 100],
} as const;

const NAMES = [
  ...Object.values(NUMBER_SETTINGS).map(([name]) => name),
  'typing_enabled',
  'quiet_start',
  'quiet_end',
  'time_zone',
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function positive(raw: string | undefined, fallback: number): number {
  const text = raw?.trim();
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : fallback;
}

function zone(raw: string | undefined): string {
  const name = raw?.trim();
  if (!name) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: name });
    return name;
  } catch {
    return 'UTC';
  }
}

/** Where a value is looked up: the organisation's own row first, then the staff default, then the built-in one. */
function lookup(rows: Map<string, string>, orgId: string, name: string): string | undefined {
  const own = rows.get(`wal_org_${orgId}_${name}`);
  return own !== undefined && own.trim() !== '' ? own : rows.get(`wal_${name}`);
}

/** Every key that can apply to one organisation, so one query reads them all. */
export function settingKeysFor(orgId: string): string[] {
  return [
    'wal_enabled_global',
    `wal_enabled_org_${orgId}`,
    ...NAMES.flatMap((name) => [`wal_${name}`, `wal_org_${orgId}_${name}`]),
  ];
}

/**
 * The switch is on only when the deploy setting and the staff setting agree: the deploy setting must be on, and the
 * organisation's own row decides, or the staff default for everyone when it has none.
 */
export function resolveSettings(rows: SettingRow[], orgId: string, deploySwitchOn: boolean): LinkedSettings {
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const own = map.get(`wal_enabled_org_${orgId}`);
  const orgSwitch = own !== undefined && own.trim() !== '' ? own.trim() : map.get('wal_enabled_global');
  const n = (field: keyof typeof NUMBER_SETTINGS) => {
    const [name, fallback] = NUMBER_SETTINGS[field];
    return positive(lookup(map, orgId, name), fallback);
  };
  const time = (name: string, fallback: string) => {
    const v = lookup(map, orgId, name);
    return v !== undefined && TIME.test(v) ? v : fallback;
  };
  const range = (minField: keyof typeof NUMBER_SETTINGS, maxField: keyof typeof NUMBER_SETTINGS) => {
    const min = n(minField);
    return [min, Math.max(min, n(maxField))] as const;
  };
  const [cooldownMin, cooldownMax] = range('cooldownMinSeconds', 'cooldownMaxSeconds');
  const [pauseMin, pauseMax] = range('pauseMinSeconds', 'pauseMaxSeconds');
  return {
    enabled: deploySwitchOn && orgSwitch === 'true',
    defaultDailyCap: n('defaultDailyCap'),
    warmupDays: n('warmupDays'),
    warmupDailyCap: n('warmupDailyCap'),
    burstSize: Math.max(1, n('burstSize')),
    burstWindowMinutes: Math.max(1, n('burstWindowMinutes')),
    cooldownMinSeconds: cooldownMin,
    cooldownMaxSeconds: cooldownMax,
    pauseMinSeconds: pauseMin,
    pauseMaxSeconds: pauseMax,
    typingEnabled: lookup(map, orgId, 'typing_enabled') === 'true',
    quietStart: time('quiet_start', '00:00'),
    quietEnd: time('quiet_end', '06:00'),
    timeZone: zone(lookup(map, orgId, 'time_zone')),
    breakerErrors: Math.max(1, n('breakerErrors')),
    breakerWindowMinutes: Math.max(1, n('breakerWindowMinutes')),
    breakerOpenMinutes: Math.max(1, n('breakerOpenMinutes')),
    inactivityDays: Math.max(1, n('inactivityDays')),
    heldMaxDays: Math.max(1, n('heldMaxDays')),
    mediaImageMb: Math.max(1, n('mediaImageMb')),
    mediaVideoMb: Math.max(1, n('mediaVideoMb')),
    mediaAudioMb: Math.max(1, n('mediaAudioMb')),
    mediaDocumentMb: Math.max(1, n('mediaDocumentMb')),
  };
}

export async function loadSettingRows(db: Db, orgId: string): Promise<SettingRow[]> {
  return db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, settingKeysFor(orgId)));
}

export async function readLinkedSettings(db: Db, orgId: string): Promise<LinkedSettings> {
  return resolveSettings(await loadSettingRows(db, orgId), orgId, process.env['WHATSAPP_LINKED_ENABLED'] === 'true');
}
