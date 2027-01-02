import type { Db } from '../db/index.js';
import { orgNames, readOrgWalSettings, readSharedWalSettings } from '../repositories/admin/whatsapp-linked.js';

type Kind = 'int' | 'bool' | 'time' | 'zone';
export type SettingDef = {
  kind: Kind;
  fallback: string;
  group: 'Volume' | 'Pace' | 'Quiet hours' | 'When it goes wrong' | 'Housekeeping' | 'Files';
  label: string;
  hint: string;
  min?: number;
  max?: number;
};

/** The defaults are the worker's own (worker/src/lib/whatsapp-linked/settings.ts) and the migration's seed. */
export const SETTING_DEFS = {
  default_daily_cap: {
    kind: 'int',
    fallback: '50',
    group: 'Volume',
    label: 'Messages a day for each number',
    hint: 'Sends over this are held until the next day.',
    min: 1,
    max: 1000,
  },
  warmup_days: {
    kind: 'int',
    fallback: '7',
    group: 'Volume',
    label: 'Days a new number is held to the lower limit',
    hint: 'Counted from the day the phone is linked.',
    min: 0,
    max: 90,
  },
  warmup_daily_cap: {
    kind: 'int',
    fallback: '20',
    group: 'Volume',
    label: 'Messages a day while a number is new',
    hint: 'Applies for the days above.',
    min: 1,
    max: 1000,
  },
  burst_size: {
    kind: 'int',
    fallback: '15',
    group: 'Pace',
    label: 'Messages before a rest',
    hint: 'After this many in the window below, the number rests.',
    min: 1,
    max: 200,
  },
  burst_window_minutes: {
    kind: 'int',
    fallback: '15',
    group: 'Pace',
    label: 'Window for those messages (minutes)',
    hint: 'A rolling window.',
    min: 1,
    max: 240,
  },
  cooldown_min_seconds: {
    kind: 'int',
    fallback: '120',
    group: 'Pace',
    label: 'Shortest rest (seconds)',
    hint: 'The rest is a random time between the shortest and the longest.',
    min: 0,
    max: 3600,
  },
  cooldown_max_seconds: {
    kind: 'int',
    fallback: '300',
    group: 'Pace',
    label: 'Longest rest (seconds)',
    hint: 'Must not be shorter than the shortest rest.',
    min: 0,
    max: 7200,
  },
  pause_min_seconds: {
    kind: 'int',
    fallback: '3',
    group: 'Pace',
    label: 'Shortest wait between two messages (seconds)',
    hint: 'The wait is random, so sends never come at an even beat.',
    min: 0,
    max: 120,
  },
  pause_max_seconds: {
    kind: 'int',
    fallback: '10',
    group: 'Pace',
    label: 'Longest wait between two messages (seconds)',
    hint: 'Must not be shorter than the shortest wait.',
    min: 0,
    max: 300,
  },
  typing_enabled: {
    kind: 'bool',
    fallback: 'false',
    group: 'Pace',
    label: 'Show "typing" before a message',
    hint: 'For one to two seconds, as a person would.',
  },
  quiet_start: {
    kind: 'time',
    fallback: '00:00',
    group: 'Quiet hours',
    label: 'Quiet hours start',
    hint: 'Nothing is sent from this time. Use 24-hour time, like 22:30.',
  },
  quiet_end: {
    kind: 'time',
    fallback: '06:00',
    group: 'Quiet hours',
    label: 'Quiet hours end',
    hint: 'Held messages go out after this time.',
  },
  time_zone: {
    kind: 'zone',
    fallback: 'UTC',
    group: 'Quiet hours',
    label: 'Time zone of the quiet hours',
    hint: 'A name like Europe/London or Africa/Lagos.',
  },
  breaker_errors: {
    kind: 'int',
    fallback: '3',
    group: 'When it goes wrong',
    label: 'Failed sends that stop a number',
    hint: 'Within the window below. WhatsApp saying "too many" stops it at once.',
    min: 1,
    max: 50,
  },
  breaker_window_minutes: {
    kind: 'int',
    fallback: '10',
    group: 'When it goes wrong',
    label: 'Window for those failures (minutes)',
    hint: '',
    min: 1,
    max: 240,
  },
  breaker_open_minutes: {
    kind: 'int',
    fallback: '45',
    group: 'When it goes wrong',
    label: 'Minutes a stopped number stays stopped',
    hint: 'Then one message is tried before it carries on.',
    min: 1,
    max: 1440,
  },
  inactivity_days: {
    kind: 'int',
    fallback: '10',
    group: 'Housekeeping',
    label: 'Days without a sign of life before a reminder',
    hint: 'Organisation admins are reminded to open WhatsApp on the phone.',
    min: 1,
    max: 90,
  },
  held_max_days: {
    kind: 'int',
    fallback: '7',
    group: 'Housekeeping',
    label: 'Days a held message waits before it is given up',
    hint: '',
    min: 1,
    max: 60,
  },
  media_image_mb: {
    kind: 'int',
    fallback: '16',
    group: 'Files',
    label: 'Largest photo (MB)',
    hint: 'The most a person can attach for a JPG, PNG or WebP photo. Applies on every platform.',
    min: 1,
    max: 64,
  },
  media_video_mb: {
    kind: 'int',
    fallback: '64',
    group: 'Files',
    label: 'Largest video (MB)',
    hint: 'The most a person can attach for an MP4 video.',
    min: 1,
    max: 200,
  },
  media_audio_mb: {
    kind: 'int',
    fallback: '16',
    group: 'Files',
    label: 'Largest audio file or voice note (MB)',
    hint: 'The most a person can attach for an MP3 or OGG file.',
    min: 1,
    max: 64,
  },
  media_document_mb: {
    kind: 'int',
    fallback: '100',
    group: 'Files',
    label: 'Largest document (MB)',
    hint: 'The most a person can attach for a PDF, Word, Excel or calendar file. The web server must also allow a file this large.',
    min: 1,
    max: 250,
  },
} as const satisfies Record<string, SettingDef>;

export type SettingName = keyof typeof SETTING_DEFS;
export const SETTING_NAMES = Object.keys(SETTING_DEFS) as SettingName[];
export const isSettingName = (name: string): name is SettingName => Object.hasOwn(SETTING_DEFS, name);

export const settingKey = (name: SettingName) => `wal_${name}`;
export const orgSettingKey = (orgId: string, name: SettingName) => `wal_org_${orgId}_${name}`;
export const orgSwitchKey = (orgId: string) => `wal_enabled_org_${orgId}`;
export const GLOBAL_SWITCH_KEY = 'wal_enabled_global';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
type Checked = { ok: true; value: string } | { ok: false; error: string };

function wholeNumber(def: SettingDef, label: string, text: string): Checked {
  const min = def.min ?? 0;
  const max = def.max ?? 1_000_000;
  const n = Number(text);
  if (!/^\d+$/.test(text) || n < min || n > max)
    return { ok: false, error: `${label} must be a whole number from ${min} to ${max}.` };
  return { ok: true, value: String(n) };
}

function zoneName(label: string, text: string): Checked {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: text });
    return { ok: true, value: text };
  } catch {
    return { ok: false, error: `${label} must be a time zone name such as Europe/London.` };
  }
}

/** Checks one value against its setting and returns the text that is stored. */
export function checkValue(name: SettingName, raw: string | number | boolean): Checked {
  const def: SettingDef = SETTING_DEFS[name];
  const text = String(raw).trim();
  if (def.kind === 'bool') {
    return text === 'true' || text === 'false'
      ? { ok: true, value: text }
      : { ok: false, error: `${def.label} must be on or off.` };
  }
  if (def.kind === 'time') {
    return TIME.test(text)
      ? { ok: true, value: text }
      : { ok: false, error: `${def.label} must be a time like 22:30.` };
  }
  return def.kind === 'zone' ? zoneName(def.label, text) : wholeNumber(def, def.label, text);
}

const PAIRS: [SettingName, SettingName, string][] = [
  ['cooldown_min_seconds', 'cooldown_max_seconds', 'The longest rest cannot be shorter than the shortest rest.'],
  ['pause_min_seconds', 'pause_max_seconds', 'The longest wait cannot be shorter than the shortest wait.'],
];

/** The error for a pair of values where the top is below the bottom, or null. `value` is what the setting will hold. */
export function pairError(value: (name: SettingName) => string): string | null {
  for (const [low, high, error] of PAIRS) if (Number(value(low)) > Number(value(high))) return error;
  return null;
}

export type OrgSettings = {
  orgId: string;
  orgName: string | null;
  enabled: boolean | null;
  overrides: { name: SettingName; value: string }[];
};

const ORG_SWITCH = /^wal_enabled_org_([0-9a-f-]{36})$/;
const ORG_ROW = /^wal_org_([0-9a-f-]{36})_(.+)$/;

function orgEntry(orgs: Map<string, OrgSettings>, orgId: string): OrgSettings {
  const found = orgs.get(orgId) ?? { orgId, orgName: null, enabled: null, overrides: [] };
  orgs.set(orgId, found);
  return found;
}

function addSwitch(orgs: Map<string, OrgSettings>, orgId: string, value: string): void {
  const v = value.trim();
  if (v === 'true' || v === 'false') orgEntry(orgs, orgId).enabled = v === 'true';
}

function addOverride(orgs: Map<string, OrgSettings>, match: RegExpExecArray, value: string): void {
  const [, orgId, name] = match;
  if (orgId && name && isSettingName(name) && value.trim() !== '')
    orgEntry(orgs, orgId).overrides.push({ name, value });
}

function addOrgRow(orgs: Map<string, OrgSettings>, key: string, value: string): void {
  const switchOf = ORG_SWITCH.exec(key)?.[1];
  if (switchOf) return addSwitch(orgs, switchOf, value);
  const row = ORG_ROW.exec(key);
  if (row) addOverride(orgs, row, value);
}

function groupByOrg(rows: { key: string; value: string }[]): Map<string, OrgSettings> {
  const orgs = new Map<string, OrgSettings>();
  for (const { key, value } of rows) addOrgRow(orgs, key, value);
  return orgs;
}

/** Every default with its built-in value, the global switch, and each organisation that has a switch or its own values. */
export async function getLinkedSettings(db: Db) {
  const shared = await readSharedWalSettings(db, [GLOBAL_SWITCH_KEY, ...SETTING_NAMES.map(settingKey)]);
  const orgRows = await readOrgWalSettings(db);
  const byKey = new Map(shared.map((r) => [r.key, r.value]));
  const settings = SETTING_NAMES.map((name) => {
    const def: SettingDef = SETTING_DEFS[name];
    return {
      name,
      kind: def.kind,
      group: def.group,
      label: def.label,
      hint: def.hint,
      fallback: def.fallback,
      value: byKey.get(settingKey(name)) ?? def.fallback,
    };
  });
  const orgs = [...groupByOrg(orgRows).values()];
  const names = await orgNames(
    db,
    orgs.map((o) => o.orgId),
  );
  for (const org of orgs) org.orgName = names.get(org.orgId) ?? null;
  orgs.sort((a, b) => (a.orgName ?? a.orgId).localeCompare(b.orgName ?? b.orgId));
  return { enabledGlobal: byKey.get(GLOBAL_SWITCH_KEY) === 'true', settings, orgs };
}

/** The largest sizes (MB) for uploaded files: the staff value when set, else the default. */
export async function mediaLimits(db: Db): Promise<{ image: number; video: number; audio: number; document: number }> {
  const rows = await readSharedWalSettings(db, [
    settingKey('media_image_mb'),
    settingKey('media_video_mb'),
    settingKey('media_audio_mb'),
    settingKey('media_document_mb'),
  ]);
  const value = (name: SettingName): number => {
    const fallback = SETTING_DEFS[name].fallback;
    const stored = rows.find((r) => r.key === settingKey(name))?.value ?? fallback;
    const checked = checkValue(name, stored);
    return Number(checked.ok ? checked.value : fallback);
  };
  return {
    image: value('media_image_mb'),
    video: value('media_video_mb'),
    audio: value('media_audio_mb'),
    document: value('media_document_mb'),
  };
}
