import { describe, expect, it } from 'vitest';
import { domainChecks } from '../services/email-domain-checks.js';
import type { DnsRecord } from '../services/email-providers/provider.js';

const rec = (record: string, status: string): DnsRecord => ({
  record,
  name: 'n',
  type: 'CNAME',
  value: 'v',
  ttl: 'Auto',
  status,
});
const dns = (table: Record<string, string[] | null>) => async (name: string) => (name in table ? table[name]! : []);
const byKey = (checks: Awaited<ReturnType<typeof domainChecks>>, key: string) => checks.find((c) => c.key === key)!;

describe('the checks of a sending domain', () => {
  it('are ready when the provider has the signing and return records and DNS has SPF and DMARC', async () => {
    const checks = await domainChecks(
      'mail.acme.example',
      [rec('DKIM', 'verified'), rec('DKIM', 'verified'), rec('SPF', 'verified')],
      dns({
        'mail.acme.example': ['v=spf1 include:amazonses.com ~all'],
        '_dmarc.mail.acme.example': ['v=DMARC1; p=quarantine; rua=mailto:d@acme.example'],
      }),
    );
    expect(checks.map((c) => [c.key, c.state])).toEqual([
      ['signing', 'ready'],
      ['returnAddress', 'ready'],
      ['spf', 'ready'],
      ['dmarc', 'ready'],
    ]);
    expect(byKey(checks, 'dmarc').detail).toContain('policy quarantine');
  });

  it('are pending for records the provider has not confirmed', async () => {
    const checks = await domainChecks(
      'mail.acme.example',
      [rec('DKIM', 'verified'), rec('DKIM', 'pending'), rec('SPF', 'failed')],
      dns({}),
    );
    expect(byKey(checks, 'signing').state).toBe('pending');
    expect(byKey(checks, 'returnAddress').state).toBe('pending');
  });

  it('are unknown when the provider lists no such records', async () => {
    const checks = await domainChecks('mail.acme.example', [], dns({}));
    expect(byKey(checks, 'signing').state).toBe('unknown');
    expect(byKey(checks, 'returnAddress').state).toBe('unknown');
  });

  it('warn, without stopping anything, when DMARC is missing, and give the record to add', async () => {
    const dmarc = byKey(await domainChecks('mail.acme.example', [], dns({})), 'dmarc');
    expect(dmarc.state).toBe('warning');
    expect(dmarc.record).toEqual({
      type: 'TXT',
      name: '_dmarc.mail.acme.example',
      value: 'v=DMARC1; p=none; rua=mailto:dmarc@mail.acme.example',
    });
  });

  it('use the DMARC record of the domain above when the sending domain has none', async () => {
    const checks = await domainChecks('mail.acme.example', [], dns({ '_dmarc.acme.example': ['v=DMARC1; p=reject'] }));
    expect(byKey(checks, 'dmarc').state).toBe('ready');
    expect(byKey(checks, 'dmarc').detail).toContain('policy reject');
  });

  it('say what a policy of none means', async () => {
    const checks = await domainChecks('acme.example', [], dns({ '_dmarc.acme.example': ['v=DMARC1; p=none'] }));
    expect(byKey(checks, 'dmarc').detail).toContain('does not block');
  });

  it('warn when there is no SPF record, and ignore text records that are not SPF', async () => {
    const checks = await domainChecks('acme.example', [], dns({ 'acme.example': ['google-site-verification=abc'] }));
    expect(byKey(checks, 'spf').state).toBe('warning');
  });

  it('are unknown, not wrong, when DNS did not answer', async () => {
    const checks = await domainChecks('acme.example', [], dns({ 'acme.example': null, '_dmarc.acme.example': null }));
    expect(byKey(checks, 'spf').state).toBe('unknown');
    expect(byKey(checks, 'dmarc').state).toBe('unknown');
  });
});

describe('where SPF and DMARC are looked up', () => {
  it('reads SPF on the return-address name the provider lists', async () => {
    const spfRecord: DnsRecord = { ...rec('SPF', 'verified'), name: 'bounce.mail.acme.example', type: 'TXT' };
    const checks = await domainChecks(
      'mail.acme.example',
      [spfRecord],
      dns({ 'bounce.mail.acme.example': ['v=spf1 include:amazonses.com ~all'] }),
    );
    expect(byKey(checks, 'spf').state).toBe('ready');
  });

  it('finds a DMARC record several labels up', async () => {
    const checks = await domainChecks(
      'news.eu.acme.example',
      [],
      dns({ '_dmarc.acme.example': ['v=DMARC1; p=reject'] }),
    );
    expect(byKey(checks, 'dmarc').state).toBe('ready');
  });
});
