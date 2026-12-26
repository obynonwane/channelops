import { describe, it, expect } from 'vitest';
import { orgLookFor } from '../lib/own-identity.js';

const org = { displayName: 'Acme Updates', logoUrl: 'https://cdn.example.com/acme.png' };
const none = { displayName: null, logoUrl: null };

describe('orgLookFor', () => {
  it("leaves a customer's own Slack app under its own name and picture", () => {
    expect(orgLookFor('slack', { ownApp: true, authType: 'oauth' }, org)).toEqual(none);
  });

  it("leaves a customer's own Telegram bot under its own name and picture", () => {
    expect(orgLookFor('telegram', { token: 'enc:abc' }, org)).toEqual(none);
    expect(orgLookFor('telegram', { customBotToken: 'enc:abc' }, org)).toEqual(none);
  });

  it('leaves a Slack connection made with a pasted token under the organisation look, as only an app of their own counts', () => {
    expect(orgLookFor('slack', { token: 'enc:abc' }, org)).toEqual(org);
  });

  it('still uses the organisation look on the shared Telegram bot and shared Slack app', () => {
    expect(orgLookFor('telegram', { sharedBot: true }, org)).toEqual(org);
    expect(orgLookFor('slack', { authType: 'oauth' }, org)).toEqual(org);
  });

  it('keeps the organisation look on other platforms', () => {
    expect(orgLookFor('teams', { token: 'x' }, org)).toEqual(org);
  });
});
