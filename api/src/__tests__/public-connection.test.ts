import { describe, it, expect } from 'vitest';
import { publicConnection } from '../lib/public-connection.js';

describe('publicConnection', () => {
  it('shows an own Discord bot by name and never its token or id', () => {
    const shown = publicConnection({
      id: 'c1',
      meta: {
        guildId: 'g1',
        guildName: 'Friends',
        mode: 'bot',
        own: true,
        botName: 'Acme Updates',
        botId: 'b1',
        token: 'enc:secret',
      },
    });
    expect(shown.meta).toEqual({
      guildId: 'g1',
      guildName: 'Friends',
      mode: 'bot',
      own: true,
      botName: 'Acme Updates',
    });
    expect(JSON.stringify(shown)).not.toContain('secret');
  });

  it('shows a WhatsApp Business Account ID but never the token or app secret', () => {
    const shown = publicConnection({
      id: 'c3',
      meta: { phoneNumberId: '555', wabaId: '999000', token: 'enc:t', appSecret: 'enc:s' },
    });
    expect(shown.meta).toEqual({ phoneNumberId: '555', wabaId: '999000' });
  });

  it('keeps a connection without meta without one', () => {
    expect('meta' in publicConnection({ id: 'c2' } as { id: string; meta?: unknown })).toBe(false);
  });
});
