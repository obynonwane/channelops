import { describe, it, expect } from 'vitest';
import { selfHostedDisconnectNotice, viberDisconnectNotice } from '../lib/disconnect-notice';

describe('viberDisconnectNotice', () => {
  it('says nothing more when the webhook was removed or there was none', () => {
    expect(viberDisconnectNotice({ ok: true, webhookRemoved: true })).toBe('Disconnected.');
    expect(viberDisconnectNotice({ ok: true, webhookRemoved: null })).toBe('Disconnected.');
  });

  it('tells the person to remove the webhook in Viber when Viber did not confirm', () => {
    expect(viberDisconnectNotice({ ok: true, webhookRemoved: false })).toMatch(
      /Remove the webhook for this bot in Viber/,
    );
  });

  it('says why the webhook stays when another connection uses the bot', () => {
    expect(viberDisconnectNotice({ ok: true, webhookRemoved: null, keptForOthers: true })).toMatch(
      /another connection/,
    );
  });
});

describe('selfHostedDisconnectNotice', () => {
  it('names the chat server whose outgoing webhook is left behind', () => {
    expect(selfHostedDisconnectNotice('mattermost')).toContain('in Mattermost');
    expect(selfHostedDisconnectNotice('rocketchat')).toContain('in Rocket.Chat');
  });
});
