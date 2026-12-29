import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../db/index.js';
import { sendingFor } from '../services/sending-identity.js';

const dbWith = (row: unknown) =>
  ({ query: { orgEmailDomains: { findFirst: vi.fn().mockResolvedValue(row) } } }) as unknown as Db;

describe('how mail for an organisation is sent from an address', () => {
  it('goes through the provider that holds a verified domain, naming the organisation', async () => {
    expect(await sendingFor(dbWith({ status: 'verified', provider: 'ses' }), 'org-1', 'news@Acme.example')).toEqual({
      provider: 'ses',
      tenant: 'org-1',
    });
  });

  it('reads the domain of an address written with a name', async () => {
    expect(
      await sendingFor(dbWith({ status: 'verified', provider: 'ses' }), 'org-1', ' ACME <news@acme.example> '),
    ).toEqual({ provider: 'ses', tenant: 'org-1' });
  });

  it('is platform mail for a domain that is not verified yet', async () => {
    expect(await sendingFor(dbWith({ status: 'pending', provider: 'ses' }), 'org-1', 'news@acme.example')).toEqual({});
  });

  it('is platform mail for an address on none of the organisation domains', async () => {
    expect(await sendingFor(dbWith(undefined), 'org-1', 'news@other.example')).toEqual({});
  });

  it('is platform mail for a value with no domain', async () => {
    expect(await sendingFor(dbWith({ status: 'verified', provider: 'ses' }), 'org-1', 'nobody')).toEqual({});
  });
});
