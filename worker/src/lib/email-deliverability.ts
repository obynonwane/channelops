export type AlertKind = 'bounce' | 'complaint';
export type AlertLevel = 'warn' | 'pause';

export type Thresholds = {
  warnBounce: number;
  warnComplaint: number;
  pauseBounce: number;
  pauseComplaint: number;
  minSends: number;
  autoPause: boolean;
  recipients: string[];
};

export const DEFAULT_THRESHOLDS: Thresholds = {
  warnBounce: 2,
  warnComplaint: 0.1,
  pauseBounce: 5,
  pauseComplaint: 0.3,
  minSends: 100,
  autoPause: true,
  recipients: [],
};

const RANK: Record<AlertLevel, number> = { warn: 1, pause: 2 };
export const rankOf = (level: AlertLevel | null): number => (level ? RANK[level] : 0);

/** Percent of sends that bounced or were reported as spam. */
export const ratePercent = (count: number, sends: number): number => (sends > 0 ? (count / sends) * 100 : 0);

/** The level a rate has reached, or null when a rate is not judged yet (too few sends) or is below every threshold. */
export function levelFor(kind: AlertKind, ratePct: number, sends: number, t: Thresholds): AlertLevel | null {
  if (sends < t.minSends) return null;
  const [warn, pause] = kind === 'bounce' ? [t.warnBounce, t.pauseBounce] : [t.warnComplaint, t.pauseComplaint];
  if (ratePct >= pause) return 'pause';
  return ratePct >= warn ? 'warn' : null;
}

/** Reads the stored settings; a missing or unreadable number keeps its default. */
export function thresholdsFrom(values: Map<string, string>): Thresholds {
  const num = (key: string, fallback: number) => {
    const n = Number(values.get(key));
    return values.has(key) && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const d = DEFAULT_THRESHOLDS;
  return {
    warnBounce: num('email_alert_warn_bounce_rate', d.warnBounce),
    warnComplaint: num('email_alert_warn_complaint_rate', d.warnComplaint),
    pauseBounce: num('email_alert_pause_bounce_rate', d.pauseBounce),
    pauseComplaint: num('email_alert_pause_complaint_rate', d.pauseComplaint),
    minSends: num('email_alert_min_sends', d.minSends),
    autoPause: values.get('email_alert_auto_pause') !== 'false',
    recipients: (values.get('email_alert_recipients') ?? '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean),
  };
}
