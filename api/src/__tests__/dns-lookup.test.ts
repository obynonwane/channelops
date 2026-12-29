import { describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ next: (async () => []) as () => Promise<string[][]> }));
vi.mock('node:dns/promises', () => ({
  Resolver: class {
    resolveTxt() {
      return answer.next();
    }
  },
}));

async function lookup(name: string) {
  const actual = await vi.importActual<typeof import('../services/dns-lookup.js')>('../services/dns-lookup.js');
  return actual.txtRecords(name);
}

const failsWith = (code: string) => () => Promise.reject(Object.assign(new Error('failed'), { code }));

describe('txtRecords', () => {
  it('joins the chunks of each record', async () => {
    answer.next = async () => [['v=spf1 ', 'include:a ~all'], ['other']];
    expect(await lookup('a.example')).toEqual(['v=spf1 include:a ~all', 'other']);
  });

  it('answers an empty list when the name has no records', async () => {
    for (const code of ['ENOTFOUND', 'ENODATA', 'NXDOMAIN']) {
      answer.next = failsWith(code);
      expect(await lookup('a.example')).toEqual([]);
    }
  });

  it('answers null when the lookup itself failed', async () => {
    answer.next = failsWith('ETIMEOUT');
    expect(await lookup('a.example')).toBeNull();
  });
});
