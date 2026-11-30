import { eq } from 'drizzle-orm';
import { systemSettings } from '../system-settings-table.js';
import { getDb } from '../../database.js';

const DEFAULTS: Record<string, string> = {
  app_name:                'ChannelOps',
  logo_url:                '',
  ai_format_model:         'claude-sonnet-4-6',
  ai_format_max_tokens:    '2048',
  ai_classify_model:       'claude-haiku-4-5-20251001',
  ai_classify_max_tokens:  '256',
  local_time_send_hour:    '9',
  freq_cap_window_days:    '7',
  link_preview_timeout_ms: '5000',
  slack_ack_reactions:                   'white_check_mark,heavy_check_mark,check,+1,thumbsup',
  trial_duration_days:                   '14',
  rate_limit_global_rpm:                 '120',
  rate_limit_auth_rpm:                   '10',
  email_overage_rate_per_thousand_cents: '250',
  webhook_retry_delays_ms:               '[0,600000,3600000,21600000]',
  max_announcement_attempts:             '5',
  circuit_breaker_failure_threshold:     '3',
  circuit_breaker_window_hours:          '24',
  line_free_monthly_quota:               '500',
  line_credit_rate:                      '2',
};

export async function getSystemSetting(key: string): Promise<string> {
  try {
    const db = getDb();
    const row = await db.query.systemSettings.findFirst({
      where: eq(systemSettings.key, key),
    });
    return row?.value ?? DEFAULTS[key] ?? '';
  } catch {
    return DEFAULTS[key] ?? '';
  }
}

// ─── App name cache ──────────────────────────────────────────────────────────
// 60-second TTL so changing app_name via admin PATCH reflects quickly without
// hitting the DB on every email or request.

let _cachedAppName: string | null = null;
let _cacheExpiresAt = 0;

export async function getAppName(): Promise<string> {
  if (_cachedAppName !== null && Date.now() < _cacheExpiresAt) {
    return _cachedAppName;
  }
  const val = await getSystemSetting('app_name');
  const name = val || (process.env['APP_NAME'] ?? 'ChannelOps');
  _cachedAppName = name;
  _cacheExpiresAt = Date.now() + 60_000;
  return name;
}

export function invalidateAppNameCache(): void {
  _cachedAppName = null;
  _cacheExpiresAt = 0;
}

// ─── Logo URL cache ──────────────────────────────────────────────────────────

let _cachedLogoUrl: string | null = null;
let _logoCacheExpiresAt = 0;

export async function getLogoUrl(): Promise<string> {
  if (_cachedLogoUrl !== null && Date.now() < _logoCacheExpiresAt) {
    return _cachedLogoUrl;
  }
  const val = await getSystemSetting('logo_url');
  const url = val || (process.env['APP_LOGO_URL'] ?? '');
  _cachedLogoUrl = url;
  _logoCacheExpiresAt = Date.now() + 60_000;
  return url;
}

export function invalidateLogoUrlCache(): void {
  _cachedLogoUrl = null;
  _logoCacheExpiresAt = 0;
}

export async function getAllSystemSettings(db: ReturnType<typeof getDb>): Promise<Record<string, string>> {
  const rows = await db.query.systemSettings.findMany();
  const map: Record<string, string> = { ...DEFAULTS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}
