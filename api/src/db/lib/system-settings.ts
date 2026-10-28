import { eq } from 'drizzle-orm';
import { createDb, systemSettings } from '../index.js';

const DEFAULTS: Record<string, string> = {
  ai_format_model:         'claude-sonnet-4-6',
  ai_format_max_tokens:    '2048',
  ai_classify_model:       'claude-haiku-4-5-20251001',
  ai_classify_max_tokens:  '256',
  local_time_send_hour:    '9',
  freq_cap_window_days:    '7',
  link_preview_timeout_ms: '5000',
  slack_ack_reactions:     'white_check_mark,heavy_check_mark,check,+1,thumbsup',
};

export async function getSystemSetting(key: string): Promise<string> {
  try {
    const db = createDb(process.env['DATABASE_URL']!);
    const row = await db.query.systemSettings.findFirst({
      where: eq(systemSettings.key, key),
    });
    return row?.value ?? DEFAULTS[key] ?? '';
  } catch {
    return DEFAULTS[key] ?? '';
  }
}

export async function getAllSystemSettings(db: ReturnType<typeof createDb>): Promise<Record<string, string>> {
  const rows = await db.query.systemSettings.findMany();
  const map: Record<string, string> = { ...DEFAULTS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}
