import { eq } from 'drizzle-orm';
import { createDb } from '../client.js';
import { systemSettings } from '../schema.js';

const DEFAULTS: Record<string, string> = {
  ai_format_model:                       'claude-sonnet-4-6',
  ai_format_max_tokens:                  '2048',
  ai_classify_model:                     'claude-haiku-4-5-20251001',
  ai_classify_max_tokens:                '256',
  local_time_send_hour:                  '9',
  freq_cap_window_days:                  '7',
  link_preview_timeout_ms:               '5000',
  slack_ack_reactions:                   'white_check_mark,heavy_check_mark,check,+1,thumbsup',
  webhook_retry_delays_ms:               '[0,600000,3600000,21600000]',
  max_announcement_attempts:             '5',
  circuit_breaker_failure_threshold:     '3',
  circuit_breaker_window_hours:          '24',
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
