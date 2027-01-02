import { describe, expect, it } from 'vitest';
import { linkWarnings } from '../lib/link-warnings.js';

describe('link shortener warning', () => {
  it('flags bit.ly, tinyurl.com, t.co and is.gd, with or without www', () => {
    for (const host of ['bit.ly', 'tinyurl.com', 't.co', 'is.gd', 'www.bit.ly'])
      expect([host, linkWarnings(`See https://${host}/abc`).length]).toEqual([host, 1]);
  });

  it('says it once for each shortener, in plain words', () => {
    const w = linkWarnings('https://bit.ly/a and https://bit.ly/b and http://t.co/c');
    expect(w.map((x) => x.code)).toEqual(['shortener', 'shortener']);
    expect(w[0]?.message).toBe(
      'bit.ly is a link shortener. WhatsApp can treat shortened links as spam, so use the full address if you can.',
    );
  });

  it('leaves ordinary links alone, including ones that only contain a shortener name', () => {
    expect(linkWarnings('https://example.com/bit.ly and https://notbit.ly/x and https://polygon.technology')).toEqual(
      [],
    );
    expect(linkWarnings('no links here')).toEqual([]);
  });
});
