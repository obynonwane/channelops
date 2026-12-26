import { describe, it, expect, vi } from 'vitest';

vi.stubEnv('APP_URL', 'https://api.channelops.test');
const setup = await import('../services/slack-own-app-setup.js');
const { OWN_APP_SCOPES, ownAppInstallUrl } = await import('../services/slack-own-app.js');

const ID = '6f1c6a0e-3f0a-4b8e-9a53-2f4f3f6f1b11';

describe('the three addresses', () => {
  it('name the app and sit under the Slack connector', () => {
    expect(setup.redirectUrlOf(ID)).toBe(`https://api.channelops.test/api/connectors/slack/apps/${ID}/callback`);
    expect(setup.eventsUrlOf(ID)).toBe(`https://api.channelops.test/api/connectors/slack/apps/${ID}/events`);
    expect(setup.interactionsUrlOf(ID)).toBe(
      `https://api.channelops.test/api/connectors/slack/apps/${ID}/interactions`,
    );
  });
});

describe('the one list of permissions', () => {
  it('is what the install link asks for', () => {
    const url = ownAppInstallUrl(ID, { clientId: 'cid', clientSecret: 's', signingSecret: 's' }, 'state');
    expect(new URL(url).searchParams.get('scope')).toBe(OWN_APP_SCOPES);
    expect(OWN_APP_SCOPES.split(',')).toEqual(setup.OWN_APP_SCOPE_LIST);
  });

  it('gives every permission and event a plain description', () => {
    for (const item of [...setup.OWN_APP_SCOPE_INFO, ...setup.OWN_APP_EVENT_INFO]) {
      expect(item.plain.length).toBeGreaterThan(5);
    }
  });
});

describe('the manifest', () => {
  const manifest = setup.ownAppManifest('Acme Updates', ID) as {
    display_information: { name: string };
    oauth_config: { redirect_urls: string[]; scopes: { bot: string[] } };
    settings: {
      event_subscriptions: { request_url: string; bot_events: string[] };
      interactivity: { is_enabled: boolean; request_url: string };
    };
  };

  it('holds the same permissions, events and addresses as the lists', () => {
    expect(manifest.oauth_config.scopes.bot).toEqual(setup.OWN_APP_SCOPE_LIST);
    expect(manifest.settings.event_subscriptions.bot_events).toEqual(setup.OWN_APP_EVENT_LIST);
    expect(manifest.oauth_config.redirect_urls).toEqual([setup.redirectUrlOf(ID)]);
    expect(manifest.settings.event_subscriptions.request_url).toBe(setup.eventsUrlOf(ID));
    expect(manifest.settings.interactivity).toEqual({ is_enabled: true, request_url: setup.interactionsUrlOf(ID) });
  });

  it('keeps the name within what Slack allows and never leaves it empty', () => {
    expect(manifest.display_information.name).toBe('Acme Updates');
    expect(setup.ownAppManifest('x'.repeat(80), ID)).toMatchObject({ display_information: { name: 'x'.repeat(35) } });
    expect(setup.ownAppManifest('   ', ID)).toMatchObject({ display_information: { name: 'ChannelOps' } });
  });

  it('carries no secret', () => {
    expect(JSON.stringify(manifest)).not.toMatch(/client_secret|signing|xox/i);
  });
});

describe('missingScopes', () => {
  it('names what Slack did not grant', () => {
    expect(setup.missingScopes(['chat:write', 'files:write'])).toContain('channels:history');
    expect(setup.missingScopes(['chat:write', 'files:write'])).not.toContain('chat:write');
  });

  it('is empty when everything was granted, and ignores extra permissions', () => {
    expect(setup.missingScopes([...setup.OWN_APP_SCOPE_LIST, 'commands'])).toEqual([]);
  });
});
