import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createConnection = vi.hoisted(() => vi.fn());
const getConnection = vi.hoisted(() => vi.fn());
const mergeMeta = vi.hoisted(() => vi.fn());
const upsertChannel = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: createConnection,
  getWhatsAppConnection: getConnection,
  mergePlatformConnectionMeta: mergeMeta,
}));
vi.mock('../repositories/channels.js', () => ({ upsertChannel }));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.slice(4),
}));

const { addWhatsAppNumber, assertNumberBelongsToAccount, updateWhatsAppAccess } =
  await import('../services/whatsapp-connector.js');

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const refused = (status: number, code: number) => ({
  ok: false,
  status,
  json: async () => ({ error: { code, message: 'raw meta text' } }),
});
const db = {} as never;
const opts = {
  audienceIds: ['a'],
  spaceId: 's',
  assignedBy: 'u',
  orgId: 'org-1',
  phoneNumberId: 'P1',
  accessToken: 'tok',
  phoneNumber: '+4477',
  wabaId: '999',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  createConnection.mockResolvedValue({ id: 'conn-1' });
  upsertChannel.mockResolvedValue({ id: 'ch-1' });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('assertNumberBelongsToAccount', () => {
  it('passes when the account lists the number', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: [{ id: 'P0' }, { id: 'P1' }] }));
    await expect(assertNumberBelongsToAccount('999', 'P1', 'tok')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]![0]).toContain('/999/phone_numbers');
    expect(fetchMock.mock.calls[0]![1].headers.Authorization).toBe('Bearer tok');
  });

  it('says so when the number belongs to another account', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: [{ id: 'P0' }] }));
    await expect(assertNumberBelongsToAccount('999', 'P1', 'tok')).rejects.toThrow('does not belong');
  });

  it('follows Meta’s paging to the next page, and only to Meta’s own address', async () => {
    fetchMock
      .mockResolvedValueOnce(
        ok({ data: [{ id: 'P0' }], paging: { next: 'https://graph.facebook.com/v27.0/999/phone_numbers?after=X' } }),
      )
      .mockResolvedValueOnce(ok({ data: [{ id: 'P1' }] }));
    await expect(assertNumberBelongsToAccount('999', 'P1', 'tok')).resolves.toBeUndefined();
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(ok({ data: [], paging: { next: 'https://evil.example/steal' } }));
    await expect(assertNumberBelongsToAccount('999', 'P1', 'tok')).rejects.toThrow('does not belong');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives a plain message when Meta cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNRESET 10.0.0.1'));
    await expect(assertNumberBelongsToAccount('999', 'P1', 'tok')).rejects.toThrow('could not be reached');
  });

  it('gives a plain reason, not Meta’s text, when the account cannot be read', async () => {
    fetchMock.mockResolvedValueOnce(refused(401, 190));
    const err = await assertNumberBelongsToAccount('999', 'P1', 'tok').catch((e: Error) => e);
    expect((err as Error).message).toContain('Reconnect');
    expect((err as Error).message).not.toContain('raw meta text');
  });
});

describe('addWhatsAppNumber', () => {
  it('stores the Business Account ID and an encrypted App Secret beside the encrypted token', async () => {
    fetchMock.mockResolvedValueOnce(ok({ verified_name: 'Acme' })).mockResolvedValueOnce(ok({ data: [{ id: 'P1' }] }));
    await addWhatsAppNumber(db, { ...opts, appSecret: 'shh-shh-shh' });
    expect(createConnection.mock.calls[0]![1].meta).toMatchObject({
      phoneNumberId: 'P1',
      wabaId: '999',
      token: 'enc:tok',
      appSecret: 'enc:shh-shh-shh',
    });
  });

  it('keeps no App Secret when none is given', async () => {
    fetchMock.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ data: [{ id: 'P1' }] }));
    await addWhatsAppNumber(db, opts);
    expect(createConnection.mock.calls[0]![1].meta).not.toHaveProperty('appSecret');
  });

  it('connects without a Business Account ID and keeps none', async () => {
    fetchMock.mockResolvedValueOnce(ok({}));
    await addWhatsAppNumber(db, { ...opts, wabaId: undefined });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createConnection.mock.calls[0]![1].meta).not.toHaveProperty('wabaId');
  });

  it('stores nothing when the number check or the account check fails', async () => {
    fetchMock.mockResolvedValueOnce(refused(400, 100));
    await expect(addWhatsAppNumber(db, opts)).rejects.toThrow('WhatsApp verification failed');
    fetchMock.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ data: [] }));
    await expect(addWhatsAppNumber(db, opts)).rejects.toThrow('does not belong');
    expect(createConnection).not.toHaveBeenCalled();
  });

  it('uses the Graph version from WHATSAPP_GRAPH_VERSION', async () => {
    vi.stubEnv('WHATSAPP_GRAPH_VERSION', 'v30.0');
    fetchMock.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ data: [{ id: 'P1' }] }));
    await addWhatsAppNumber(db, opts);
    expect(fetchMock.mock.calls.every((c) => String(c[0]).startsWith('https://graph.facebook.com/v30.0/'))).toBe(true);
  });
});

describe('updateWhatsAppAccess', () => {
  const conn = { id: 'conn-1', meta: { token: 'enc:tok', phoneNumberId: 'P1' } };

  it('checks and saves a new Business Account ID and an encrypted App Secret', async () => {
    getConnection.mockResolvedValueOnce(conn);
    fetchMock.mockResolvedValueOnce(ok({ data: [{ id: 'P1' }] }));
    expect(
      await updateWhatsAppAccess(db, {
        orgId: 'org-1',
        connectionId: 'conn-1',
        wabaId: '999',
        appSecret: 'shh-shh-shh',
      }),
    ).toBe('updated');
    expect(mergeMeta).toHaveBeenCalledWith(db, 'conn-1', 'org-1', { wabaId: '999', appSecret: 'enc:shh-shh-shh' });
    expect(fetchMock.mock.calls[0]![1].headers.Authorization).toBe('Bearer tok');
  });

  it('is not_found for a connection that is not the organisation’s', async () => {
    getConnection.mockResolvedValueOnce(undefined);
    expect(await updateWhatsAppAccess(db, { orgId: 'org-1', connectionId: 'x', wabaId: '999' })).toBe('not_found');
    expect(mergeMeta).not.toHaveBeenCalled();
  });

  it('saves nothing when the account does not own the number', async () => {
    getConnection.mockResolvedValueOnce(conn);
    fetchMock.mockResolvedValueOnce(ok({ data: [] }));
    await expect(updateWhatsAppAccess(db, { orgId: 'org-1', connectionId: 'conn-1', wabaId: '999' })).rejects.toThrow();
    expect(mergeMeta).not.toHaveBeenCalled();
  });
});
