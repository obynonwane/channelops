import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { senderAddress } from '../lib/sender-address';

type Case = {
  name: string;
  announcementDomainId: string;
  space: { emailDomainId: string | null; emailFromAddress: string } | null;
  domains: { id: string; domain: string; status: string; isPrimary: boolean; fromAddress: string }[];
  expected: string | null;
};

// The worker runs the same file (worker/src/__tests__/email-sender.test.ts): the two copies of the rule must agree.
const cases = JSON.parse(
  readFileSync(resolve(__dirname, '../../../tools/fixtures/email-sender-cases.json'), 'utf8'),
) as Case[];

describe('senderAddress: the address the worker sends an email announcement from', () => {
  it.each(cases)('$name', ({ announcementDomainId, space, domains, expected }) => {
    expect(senderAddress({ announcementDomainId, space: space ?? undefined, domains })).toBe(expected);
  });
});
