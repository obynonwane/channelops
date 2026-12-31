import { describe, expect, it } from 'vitest';
import { telegramNameLine } from '../lib/own-identity.js';

const own = { sharedBot: false, token: 'enc' };
const shared = { sharedBot: true };

describe('the bold name line that opens a Telegram message', () => {
  it('is left out for a customer own bot, whose own name already shows above the message', () => {
    expect(telegramNameLine(own, false, 'Silyo')).toBeNull();
  });

  it('stays on a channel shared with another company, so readers know who it is from', () => {
    expect(telegramNameLine(own, true, 'Silyo')).toBe('Silyo');
    expect(telegramNameLine(shared, true, 'Silyo')).toBe('Silyo');
  });

  it('is off for the shared ChannelOps bot unless the organisation turned it on', () => {
    expect(telegramNameLine(shared, false, 'Silyo')).toBeNull();
    expect(telegramNameLine({ ...shared, showNameLine: true }, false, 'Silyo')).toBe('Silyo');
    expect(telegramNameLine({ ...shared, showNameLine: false }, false, 'Silyo')).toBeNull();
  });

  it('is off when the connection has no settings, or a value that is not a plain true', () => {
    expect(telegramNameLine(null, false, 'Silyo')).toBeNull();
    expect(telegramNameLine(undefined, false, 'Silyo')).toBeNull();
    expect(telegramNameLine({ ...shared, showNameLine: 'true' }, false, 'Silyo')).toBeNull();
  });

  it('is empty when there is no name to show', () => {
    expect(telegramNameLine(shared, false, null)).toBeNull();
    expect(telegramNameLine(shared, true, undefined)).toBeNull();
  });
});
