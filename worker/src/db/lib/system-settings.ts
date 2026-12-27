import { eq } from 'drizzle-orm';
import { createDb } from '../client.js';
import { systemSettings } from '../schema.js';
import { aiMaxTokens, aiModel } from '../../lib/ai-models.js';

const DEFAULTS: Record<string, string> = {
  get ai_format_model() {
    return aiModel('compose');
  },
  get ai_format_max_tokens() {
    return String(aiMaxTokens('compose'));
  },
  get ai_classify_model() {
    return aiModel('classify');
  },
  get ai_classify_max_tokens() {
    return String(aiMaxTokens('classify'));
  },
  credits_enforced: 'false',
  active_email_provider: 'resend',
  local_time_send_hour: '9',
  freq_cap_window_days: '7',
  link_preview_timeout_ms: '5000',
  slack_ack_reactions: 'white_check_mark,heavy_check_mark,check,+1,thumbsup',
  webhook_retry_delays_ms: '[0,600000,3600000,21600000]',
  max_announcement_attempts: '5',
  circuit_breaker_failure_threshold: '3',
  circuit_breaker_window_hours: '24',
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
