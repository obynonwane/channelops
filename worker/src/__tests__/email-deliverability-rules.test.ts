import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, levelFor, ratePercent, thresholdsFrom } from '../lib/email-deliverability.js';

const t = DEFAULT_THRESHOLDS;

describe('judging a rate', () => {
  it('says nothing under the minimum number of sends, however bad the rate', () => {
    expect(levelFor('bounce', 50, 99, t)).toBeNull();
    expect(levelFor('bounce', 50, 100, t)).toBe('pause');
  });

  it('warns at the warn rate and pauses at the pause rate, each kind by its own numbers', () => {
    expect(levelFor('bounce', 1.9, 1000, t)).toBeNull();
    expect(levelFor('bounce', 2, 1000, t)).toBe('warn');
    expect(levelFor('bounce', 5, 1000, t)).toBe('pause');
    expect(levelFor('complaint', 0.09, 1000, t)).toBeNull();
    expect(levelFor('complaint', 0.1, 1000, t)).toBe('warn');
    expect(levelFor('complaint', 0.3, 1000, t)).toBe('pause');
  });

  it('is a percent of sends', () => {
    expect(ratePercent(5, 200)).toBe(2.5);
    expect(ratePercent(5, 0)).toBe(0);
  });
});

describe('the staff settings', () => {
  it('keep their defaults when nothing is stored', () => {
    expect(thresholdsFrom(new Map())).toEqual(DEFAULT_THRESHOLDS);
  });

  it('read stored numbers, the switch and the recipients', () => {
    const read = thresholdsFrom(
      new Map([
        ['email_alert_warn_bounce_rate', '1.5'],
        ['email_alert_min_sends', '50'],
        ['email_alert_auto_pause', 'false'],
        ['email_alert_recipients', 'a@x.test, b@x.test ,'],
        ['email_alert_pause_bounce_rate', 'not a number'],
      ]),
    );
    expect(read).toMatchObject({ warnBounce: 1.5, minSends: 50, autoPause: false, pauseBounce: 5 });
    expect(read.recipients).toEqual(['a@x.test', 'b@x.test']);
  });
});
