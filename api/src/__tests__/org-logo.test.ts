import { describe, it, expect, vi, beforeEach } from 'vitest';

const putObject = vi.fn();
const deleteObject = vi.fn();
const getObjectBytes = vi.fn();
vi.mock('../lib/object-storage.js', () => ({
  publicStorageConfigured: () => storageOn,
  putObject,
  deleteObject,
  getObjectBytes,
  publicUrlFor: (key: string) => `https://files.example.test/${key}`,
}));

const getOrg = vi.fn();
const updateOrgBranding = vi.fn();
vi.mock('../repositories/orgs.js', () => ({ getOrg, updateOrgBranding }));

let storageOn = true;
const {
  uploadOrgLogo,
  dropReplacedLogo,
  removeOrgLogo,
  logoStorageKey,
  readStoredLogo,
  slackNeedsReconnect,
  LOGO_MAX_BYTES,
} = await import('../services/org-logo.js');

const db = {} as never;
const ORG = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const png = { type: 'image/png', size: 10, bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]) };
const jpg = { type: 'image/jpeg', size: 10, bytes: Buffer.from([0xff, 0xd8, 0xff, 1]) };

beforeEach(() => {
  vi.clearAllMocks();
  storageOn = true;
  getOrg.mockResolvedValue({ id: ORG, logoUrl: null });
  updateOrgBranding.mockResolvedValue({});
});

describe('uploadOrgLogo', () => {
  it('stores the file under the org folder and saves the address', async () => {
    const res = await uploadOrgLogo(db, ORG, png);
    expect(res).toEqual({
      ok: true,
      logoUrl: expect.stringMatching(/^https:\/\/files\.example\.test\/logos\/1111.*\.png$/),
    });
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^logos/${ORG}/\\d+\\.png$`)),
      png.bytes,
      'image/png',
    );
    expect(updateOrgBranding).toHaveBeenCalledWith(db, ORG, { logoUrl: expect.any(String) });
  });

  it('uses .jpg for a JPG', async () => {
    await uploadOrgLogo(db, ORG, jpg);
    expect(putObject.mock.calls[0]![0]).toMatch(/\.jpg$/);
  });

  it('rejects a type that is not PNG or JPG in plain words', async () => {
    const res = await uploadOrgLogo(db, ORG, { ...png, type: 'image/gif' });
    expect(res).toEqual({ ok: false, status: 400, error: 'Use a PNG or JPG picture.' });
    expect(putObject).not.toHaveBeenCalled();
  });

  it('rejects a file over 1 MB', async () => {
    const res = await uploadOrgLogo(db, ORG, { ...png, size: LOGO_MAX_BYTES + 1 });
    expect(res).toEqual({ ok: false, status: 400, error: 'That picture is larger than 1 MB. Use a smaller one.' });
  });

  it('says so when storage is not set up', async () => {
    storageOn = false;
    const res = await uploadOrgLogo(db, ORG, png);
    expect(res).toEqual({
      ok: false,
      status: 503,
      error: 'Picture upload is not set up on this server yet. Ask your administrator.',
    });
  });

  it('deletes the previous stored logo after saving the new one', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: `https://files.example.test/logos/${ORG}/1.png` });
    await uploadOrgLogo(db, ORG, png);
    expect(deleteObject).toHaveBeenCalledWith(`logos/${ORG}/1.png`);
    expect(updateOrgBranding.mock.invocationCallOrder[0]!).toBeLessThan(deleteObject.mock.invocationCallOrder[0]!);
  });

  it('never deletes a pasted address', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: 'https://example.com/logo.png' });
    await uploadOrgLogo(db, ORG, png);
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it("never deletes another org's file even if the saved address points at it", async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: `https://files.example.test/logos/${OTHER}/1.png` });
    await uploadOrgLogo(db, ORG, png);
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('upload safety', () => {
  it('rejects a file whose bytes are not the type it claims', async () => {
    const res = await uploadOrgLogo(db, ORG, { ...png, type: 'image/jpeg' });
    expect(res).toEqual({ ok: false, status: 400, error: 'Use a PNG or JPG picture.' });
    expect(putObject).not.toHaveBeenCalled();
  });

  it('removes the new file again when saving the address fails', async () => {
    updateOrgBranding.mockRejectedValue(new Error('db down'));
    await expect(uploadOrgLogo(db, ORG, png)).rejects.toThrow('db down');
    expect(deleteObject).toHaveBeenCalledWith(putObject.mock.calls[0]![0]);
  });
});

describe('dropReplacedLogo', () => {
  it('deletes our old file when the address changed, and leaves pasted or unchanged ones', async () => {
    await dropReplacedLogo(ORG, `https://x.test/logos/${ORG}/1.png`, null);
    expect(deleteObject).toHaveBeenCalledWith(`logos/${ORG}/1.png`);
    deleteObject.mockClear();
    await dropReplacedLogo(ORG, `https://x.test/logos/${ORG}/1.png`, `https://x.test/logos/${ORG}/1.png`);
    await dropReplacedLogo(ORG, 'https://example.com/a.png', null);
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('removeOrgLogo', () => {
  it('clears the address and deletes our stored file', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: `https://files.example.test/logos/${ORG}/5.jpg` });
    await removeOrgLogo(db, ORG);
    expect(updateOrgBranding).toHaveBeenCalledWith(db, ORG, { logoUrl: null });
    expect(deleteObject).toHaveBeenCalledWith(`logos/${ORG}/5.jpg`);
  });

  it('clears a pasted address without touching storage', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: 'https://example.com/a.png' });
    await removeOrgLogo(db, ORG);
    expect(updateOrgBranding).toHaveBeenCalledWith(db, ORG, { logoUrl: null });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('logoStorageKey', () => {
  it('finds our key and refuses anything with a path trick', () => {
    expect(logoStorageKey(ORG, `https://x.test/logos/${ORG}/9.png`)).toBe(`logos/${ORG}/9.png`);
    expect(logoStorageKey(ORG, `https://x.test/logos/${ORG}/../${OTHER}/9.png`)).toBeUndefined();
    expect(logoStorageKey(ORG, null)).toBeUndefined();
  });
});

describe('readStoredLogo', () => {
  it('returns the bytes and whether it is a JPG', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: `https://x.test/logos/${ORG}/9.jpg` });
    getObjectBytes.mockResolvedValue(Buffer.from('jpg'));
    expect(await readStoredLogo(db, ORG)).toEqual({ ok: true, bytes: Buffer.from('jpg'), isJpeg: true });
  });

  it('says there is no stored logo for a pasted address', async () => {
    getOrg.mockResolvedValue({ id: ORG, logoUrl: 'https://example.com/a.jpg' });
    expect(await readStoredLogo(db, ORG)).toEqual({ ok: false, reason: 'not_stored' });
    expect(getObjectBytes).not.toHaveBeenCalled();
  });
});

describe('slackNeedsReconnect', () => {
  const conn = (scopes: unknown) => ({ meta: scopes === undefined ? {} : { grantedScopes: scopes } });
  it('is true when a Slack connection lacks the custom name and logo permission', () => {
    expect(slackNeedsReconnect([conn(['chat:write'])])).toBe(true);
  });
  it('is false when every connection has it', () => {
    expect(slackNeedsReconnect([conn(['chat:write', 'chat:write.customize'])])).toBe(false);
  });
  it('is false with no Slack connection', () => {
    expect(slackNeedsReconnect([])).toBe(false);
  });
  it('is true when the granted list is missing', () => {
    expect(slackNeedsReconnect([conn(undefined)])).toBe(true);
  });
});
