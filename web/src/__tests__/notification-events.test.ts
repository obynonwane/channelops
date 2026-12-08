import { describe, it, expect } from 'vitest';
import { prefsFromEvents, eventsFromPrefs } from '../lib/notification-events';

describe('prefsFromEvents', () => {
  it('turns a row on when every event it switches is on', () => {
    const prefs = prefsFromEvents(['send_failed', 'channel_disconnected', 'approval_approved']);
    expect(prefs['send_failure']).toBe(true);
    expect(prefs['channel_disconnected']).toBe(true);
    expect(prefs['approval_done']).toBe(false);
    expect(prefs['send_success']).toBe(false);
  });
});

describe('eventsFromPrefs', () => {
  it('saves the events of the rows that are on and keeps events the page does not show', () => {
    const saved = eventsFromPrefs({ send_failure: true, channel_disconnected: false, approval_done: true }, [
      'send_failed',
      'channel_disconnected',
      'trial_expiring',
    ]);
    expect(saved.sort()).toEqual(['approval_approved', 'approval_rejected', 'send_failed', 'trial_expiring']);
  });

  it('round-trips', () => {
    const on = ['send_succeeded', 'channel_disconnected', 'reminder_deadline', 'email_bounce'];
    expect(eventsFromPrefs(prefsFromEvents(on), on).sort()).toEqual([...on].sort());
  });
});
