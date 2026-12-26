import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chooseSenderAddress } from '../lib/email-sender.js';

type Case = {
  name: string;
  announcementDomainId: string;
  space: { emailDomainId: string | null; emailFromAddress: string } | null;
  domains: { id: string; domain: string; status: string; isPrimary: boolean; fromAddress: string }[];
  expected: string | null;
};

// The web app runs the same file (web/src/__tests__/sender-address.test.ts): the two copies of the rule must agree.
const cases = JSON.parse(
  readFileSync(resolve(__dirname, '../../../tools/fixtures/email-sender-cases.json'), 'utf8'),
) as Case[];

describe('chooseSenderAddress: the address an email announcement is sent from', () => {
  it.each(cases)('$name', ({ announcementDomainId, space, domains, expected }) => {
    expect(chooseSenderAddress({ announcementDomainId, space: space ?? undefined, domains })).toBe(expected);
  });
});

describe('chooseSenderAddress: a domain without a default address', () => {
  it('uses noreply when the stored address is null', () => {
    const domains = [{ id: 'd1', domain: 'org.example', status: 'verified', isPrimary: true, fromAddress: null }];
    expect(chooseSenderAddress({ announcementDomainId: '', space: undefined, domains })).toBe('noreply@org.example');
  });
});
