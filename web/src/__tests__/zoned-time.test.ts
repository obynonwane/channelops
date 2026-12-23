import { describe, it, expect, beforeEach } from 'vitest';
import {
  allZones,
  isValidZone,
  rememberedZone,
  rememberZone,
  utcToZoned,
  zonedToUtc,
  zoneName,
} from '../lib/zoned-time';

describe('zonedToUtc', () => {
  it.each([
    ['2026-12-21T09:57', 'America/New_York', '2026-12-21T14:57:00.000Z'],
    ['2026-07-21T09:57', 'America/New_York', '2026-07-21T13:57:00.000Z'],
    ['2026-12-21T09:00', 'Europe/Berlin', '2026-12-21T08:00:00.000Z'],
    ['2026-12-21T09:00', 'Asia/Kolkata', '2026-12-21T03:30:00.000Z'],
    ['2026-12-21T09:00', 'Asia/Kathmandu', '2026-12-21T03:15:00.000Z'],
    ['2026-12-21T09:00', 'Pacific/Auckland', '2026-12-20T20:00:00.000Z'],
    ['2026-12-21T09:00', 'UTC', '2026-12-21T09:00:00.000Z'],
  ])('%s in %s is %s', (wall, zone, iso) => {
    expect(zonedToUtc(wall, zone)).toEqual({ iso, movedForward: false });
  });

  it('moves a skipped spring hour forward and says so', () => {
    expect(zonedToUtc('2026-03-08T02:30', 'America/New_York')).toEqual({
      iso: '2026-03-08T07:30:00.000Z',
      movedForward: true,
    });
    expect(zonedToUtc('2026-03-29T02:30', 'Europe/Berlin')).toEqual({
      iso: '2026-03-29T01:30:00.000Z',
      movedForward: true,
    });
  });

  it('uses the first of an hour that happens twice in autumn', () => {
    expect(zonedToUtc('2026-11-01T01:30', 'America/New_York')).toEqual({
      iso: '2026-11-01T05:30:00.000Z',
      movedForward: false,
    });
    expect(zonedToUtc('2026-10-25T02:30', 'Europe/Berlin')).toEqual({
      iso: '2026-10-25T00:30:00.000Z',
      movedForward: false,
    });
  });

  it('does not move the hours either side of a change', () => {
    expect(zonedToUtc('2026-03-08T01:59', 'America/New_York')?.movedForward).toBe(false);
    expect(zonedToUtc('2026-03-08T03:00', 'America/New_York')).toEqual({
      iso: '2026-03-08T07:00:00.000Z',
      movedForward: false,
    });
  });

  it('is null for text that is not a time or a zone that does not exist', () => {
    expect(zonedToUtc('', 'UTC')).toBeNull();
    expect(zonedToUtc('2026-02-30T10:00', 'UTC')).toBeNull();
    expect(zonedToUtc('2026-12-21T25:00', 'UTC')).toBeNull();
    expect(zonedToUtc('2026-12-21T09:00', 'Mars/Olympus')).toBeNull();
  });
});

describe('utcToZoned', () => {
  it('shows an instant on the clock of the zone', () => {
    expect(utcToZoned('2026-12-21T14:57:00Z', 'America/New_York')).toBe('2026-12-21T09:57');
    expect(utcToZoned('2026-12-21T14:57:00Z', 'Asia/Tokyo')).toBe('2026-12-21T23:57');
    expect(utcToZoned('2026-12-21T22:00:00Z', 'Pacific/Auckland')).toBe('2026-12-22T11:00');
  });

  it('round-trips with zonedToUtc', () => {
    for (const zone of ['America/Los_Angeles', 'Europe/London', 'Australia/Lord_Howe', 'UTC']) {
      const iso = '2026-09-14T17:45:00.000Z';
      expect(zonedToUtc(utcToZoned(iso, zone), zone)?.iso).toBe(iso);
    }
  });

  it('is empty for text it cannot read', () => {
    expect(utcToZoned('nope', 'UTC')).toBe('');
    expect(utcToZoned('2026-12-21T14:57:00Z', 'Mars/Olympus')).toBe('');
  });
});

describe('zones', () => {
  beforeEach(() => window.localStorage.clear());

  it('remembers a chosen zone and ignores a bad one', () => {
    rememberZone('Asia/Tokyo');
    expect(rememberedZone()).toBe('Asia/Tokyo');
    window.localStorage.setItem('channelops.timeZone', 'Mars/Olympus');
    expect(rememberedZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('lists UTC and validates names', () => {
    expect(allZones()).toContain('UTC');
    expect(isValidZone('Europe/Berlin')).toBe(true);
    expect(isValidZone('Mars/Olympus')).toBe(false);
  });

  it('names a zone in words', () => {
    expect(zoneName('Europe/Berlin', new Date('2026-12-21T12:00:00Z'))).toBe('Central European Standard Time');
  });
});
