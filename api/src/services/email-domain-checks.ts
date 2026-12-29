import { txtRecords } from './dns-lookup.js';
import type { DnsRecord } from './email-providers/provider.js';

export type DomainCheck = {
  key: 'signing' | 'returnAddress' | 'spf' | 'dmarc';
  /** `warning` never stops sending; `pending` is a record the provider has not seen yet; `unknown` is a lookup that did not answer. */
  state: 'ready' | 'warning' | 'pending' | 'unknown';
  title: string;
  detail: string;
  /** The record to add, when there is one. */
  record?: { type: string; name: string; value: string };
};

type Lookup = (name: string) => Promise<string[] | null>;

/** The checks that come from the provider's own record list: signing (DKIM) and the return address. */
function fromProvider(
  records: DnsRecord[],
  label: string,
  copy: { key: 'signing' | 'returnAddress'; title: string; ready: string; pending: string },
): DomainCheck {
  const mine = records.filter((r) => r.record === label);
  if (mine.length === 0) {
    return {
      key: copy.key,
      state: 'unknown',
      title: copy.title,
      detail: 'Your email provider did not list these records yet.',
    };
  }
  const done = mine.every((r) => r.status === 'verified');
  return {
    key: copy.key,
    state: done ? 'ready' : 'pending',
    title: copy.title,
    detail: done ? copy.ready : copy.pending,
  };
}

async function spfCheck(domain: string, records: DnsRecord[], lookup: Lookup): Promise<DomainCheck> {
  const title = 'SPF record';
  const names = [domain, ...records.filter((r) => r.record === 'SPF' && r.type === 'TXT').map((r) => r.name)];
  const answers = await Promise.all([...new Set(names)].map((n) => lookup(n)));
  const found = answers.every((a) => a === null) ? null : answers.flatMap((a) => a ?? []);
  if (found === null)
    return {
      key: 'spf',
      state: 'unknown',
      title,
      detail: 'We could not look this up just now. Try again in a minute.',
    };
  return found.some((t) => /^v=spf1\b/i.test(t.trim()))
    ? { key: 'spf', state: 'ready', title, detail: `${domain} has an SPF record.` }
    : {
        key: 'spf',
        state: 'warning',
        title,
        detail: `${domain} has no SPF record. Mail still sends. If you send other mail from this domain, ask whoever runs your DNS to add one.`,
      };
}

const POLICY_WORDS: Record<string, string> = {
  none: 'it only watches for fake mail and does not block it',
  quarantine: 'mail that fails the check goes to spam',
  reject: 'mail that fails the check is refused',
};

/** The DMARC record for the domain, or for the domain it sits under, since a record on the parent covers it. */
async function dmarcFor(domain: string, lookup: Lookup): Promise<string[] | null> {
  const own = await lookup(`_dmarc.${domain}`);
  if (own === null || own.some((t) => /^v=DMARC1/i.test(t.trim()))) return own;
  let labels = domain.split('.').slice(1);
  let found: string[] | null = own;
  while (labels.length >= 2) {
    found = await lookup(`_dmarc.${labels.join('.')}`);
    if (found === null || found.some((t) => /^v=DMARC1/i.test(t.trim()))) return found;
    labels = labels.slice(1);
  }
  return found;
}

async function dmarcCheck(domain: string, lookup: Lookup): Promise<DomainCheck> {
  const title = 'DMARC record';
  const found = await dmarcFor(domain, lookup);
  if (found === null)
    return {
      key: 'dmarc',
      state: 'unknown',
      title,
      detail: 'We could not look this up just now. Try again in a minute.',
    };
  const record = found.find((t) => /^v=DMARC1/i.test(t.trim()));
  if (!record) {
    return {
      key: 'dmarc',
      state: 'warning',
      title,
      detail:
        'No DMARC record found. Mail still sends, but Gmail and Yahoo expect one. Add this record, and change the address to one you read.',
      record: { type: 'TXT', name: `_dmarc.${domain}`, value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}` },
    };
  }
  const policy = /\bp=(none|quarantine|reject)\b/i.exec(record)?.[1]?.toLowerCase() ?? 'none';
  return { key: 'dmarc', state: 'ready', title, detail: `DMARC is on (policy ${policy}): ${POLICY_WORDS[policy]}.` };
}

/** Plain-language readiness of a sending domain. SPF and DMARC come from DNS for every provider; signing and the return address from the provider's record list. */
export async function domainChecks(
  domain: string,
  records: DnsRecord[],
  lookup: Lookup = txtRecords,
): Promise<DomainCheck[]> {
  const [spf, dmarc] = await Promise.all([spfCheck(domain, records, lookup), dmarcCheck(domain, lookup)]);
  return [
    fromProvider(records, 'DKIM', {
      key: 'signing',
      title: 'Signing',
      ready: 'Your mail is signed, so receivers can tell it really comes from you.',
      pending: 'Signing is not confirmed yet. Add the signing records above, then check again.',
    }),
    fromProvider(records, 'SPF', {
      key: 'returnAddress',
      title: 'Return address',
      ready: 'Bounces come back to us, so we can stop writing to addresses that do not work.',
      pending: 'The return address is not confirmed yet. Add the records above, then check again.',
    }),
    spf,
    dmarc,
  ];
}
