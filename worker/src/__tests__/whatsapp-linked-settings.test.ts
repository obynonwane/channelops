import { describe, expect, it } from 'vitest';
import { resolveSettings, settingKeysFor } from '../lib/whatsapp-linked/settings.js';

const org = '11111111-1111-4111-8111-111111111111';
const otherOrg = '22222222-2222-4222-8222-222222222222';

describe('resolveSettings', () => {
  it('is off unless the deploy switch and the staff setting are both on', () => {
    const on = [{ key: 'wal_enabled_global', value: 'true' }];
    expect(resolveSettings(on, org, true).enabled).toBe(true);
    expect(resolveSettings(on, org, false).enabled).toBe(false);
    expect(resolveSettings([], org, true).enabled).toBe(false);
  });

  it("lets an organisation's own switch beat the staff default, both ways", () => {
    const offFor = [
      { key: 'wal_enabled_global', value: 'true' },
      { key: `wal_enabled_org_${org}`, value: 'false' },
    ];
    const onFor = [
      { key: 'wal_enabled_global', value: 'false' },
      { key: `wal_enabled_org_${org}`, value: 'true' },
    ];
    expect(resolveSettings(offFor, org, true).enabled).toBe(false);
    expect(resolveSettings(onFor, org, true).enabled).toBe(true);
    expect(resolveSettings(onFor, otherOrg, true).enabled).toBe(false);
  });

  it('uses built-in values when no row exists, the staff value when one does, and the organisation value over both', () => {
    expect(resolveSettings([], org, true).defaultDailyCap).toBe(50);
    const rows = [
      { key: 'wal_default_daily_cap', value: '80' },
      { key: `wal_org_${org}_default_daily_cap`, value: '30' },
    ];
    expect(resolveSettings(rows, org, true).defaultDailyCap).toBe(30);
    expect(resolveSettings(rows, otherOrg, true).defaultDailyCap).toBe(80);
  });

  it('ignores a value that is not a number or a time, and keeps a range in order', () => {
    const rows = [
      { key: 'wal_default_daily_cap', value: 'lots' },
      { key: 'wal_quiet_start', value: '25:99' },
      { key: 'wal_cooldown_min_seconds', value: '400' },
      { key: 'wal_cooldown_max_seconds', value: '100' },
    ];
    const s = resolveSettings(rows, org, true);
    expect(s.defaultDailyCap).toBe(50);
    expect(s.quietStart).toBe('00:00');
    expect(s.cooldownMinSeconds).toBe(400);
    expect(s.cooldownMaxSeconds).toBe(400);
  });

  it('uses the organisation time zone for quiet hours, and UTC when it is missing or not a zone', () => {
    expect(resolveSettings([], org, true).timeZone).toBe('UTC');
    expect(resolveSettings([{ key: `wal_org_${org}_time_zone`, value: 'Africa/Lagos' }], org, true).timeZone).toBe(
      'Africa/Lagos',
    );
    expect(resolveSettings([{ key: 'wal_time_zone', value: 'Not/AZone' }], org, true).timeZone).toBe('UTC');
  });

  it('asks only for keys that can apply to this organisation', () => {
    const keys = settingKeysFor(org);
    expect(keys).toContain(`wal_org_${org}_burst_size`);
    expect(keys.some((k) => k.includes(otherOrg))).toBe(false);
  });
  it('treats a blank or non-numeric staff value as unset, so a cleared field never switches a limit off', () => {
    const rows = [
      { key: 'wal_pause_min_seconds', value: '' },
      { key: 'wal_pause_max_seconds', value: '   ' },
      { key: 'wal_default_daily_cap', value: '' },
      { key: 'wal_warmup_days', value: '-3' },
      { key: 'wal_burst_size', value: '1e3' },
    ];
    const s = resolveSettings(rows, org, true);
    expect(s.pauseMinSeconds).toBe(3);
    expect(s.pauseMaxSeconds).toBe(10);
    expect(s.defaultDailyCap).toBe(50);
    expect(s.warmupDays).toBe(7);
    expect(s.burstSize).toBe(15);
  });

  it('does not let a blank organisation row hide a valid staff value', () => {
    const rows = [
      { key: 'wal_default_daily_cap', value: '80' },
      { key: `wal_org_${org}_default_daily_cap`, value: '' },
    ];
    expect(resolveSettings(rows, org, true).defaultDailyCap).toBe(80);
  });

  it('treats a blank organisation switch as unset and falls back to the staff default', () => {
    const rows = [
      { key: 'wal_enabled_global', value: 'true' },
      { key: `wal_enabled_org_${org}`, value: ' ' },
    ];
    expect(resolveSettings(rows, org, true).enabled).toBe(true);
  });
});
