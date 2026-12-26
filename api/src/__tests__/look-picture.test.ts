import { describe, it, expect, vi, beforeEach } from 'vitest';

const putObject = vi.fn();
vi.mock('../lib/object-storage.js', () => ({
  publicStorageConfigured: () => storageOn,
  putObject,
  deleteObject: vi.fn(),
  getObjectBytes: vi.fn(),
  publicUrlFor: (key: string) => `https://files.example.test/${key}`,
}));
const updateOrgBranding = vi.fn();
vi.mock('../repositories/orgs.js', () => ({ getOrg: vi.fn(), updateOrgBranding }));

let storageOn = true;
const { storeLookPicture } = await import('../services/look-picture.js');
const { LOGO_MAX_BYTES, logoStorageKey } = await import('../services/org-logo.js');

const ORG = '11111111-1111-1111-1111-111111111111';
const png = { type: 'image/png', size: 10, bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]) };
const jpg = { type: 'image/jpeg', size: 10, bytes: Buffer.from([0xff, 0xd8, 0xff, 1]) };

beforeEach(() => {
  vi.clearAllMocks();
  storageOn = true;
  putObject.mockResolvedValue(undefined);
});

describe('storeLookPicture', () => {
  it('stores the picture in the organisation folder and gives back its address, saving nothing else', async () => {
    const res = await storeLookPicture(ORG, png);
    expect(res).toEqual({
      ok: true,
      logoUrl: expect.stringMatching(/^https:\/\/files\.example\.test\/logos\/1111.*\.png$/),
    });
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^logos/${ORG}/looks/look-\\d+-[a-z0-9]+\\.png$`)),
      png.bytes,
      'image/png',
    );
    expect(updateOrgBranding).not.toHaveBeenCalled();
  });

  it('gives each upload its own name, so replacing a picture never shows the old one from a cache', async () => {
    await storeLookPicture(ORG, png);
    await storeLookPicture(ORG, png);
    expect(putObject.mock.calls[0]![0]).not.toBe(putObject.mock.calls[1]![0]);
  });

  it("uses .jpg for a JPG, and the file counts as one of the organisation's own pictures", async () => {
    const res = await storeLookPicture(ORG, jpg);
    expect(putObject.mock.calls[0]![0]).toMatch(/\.jpg$/);
    expect(res.ok && logoStorageKey(ORG, res.logoUrl)).toBeTruthy();
  });

  it('refuses a type that is not PNG or JPG, in plain words', async () => {
    expect(await storeLookPicture(ORG, { ...png, type: 'image/gif' })).toEqual({
      ok: false,
      status: 400,
      error: 'Use a PNG or JPG picture.',
    });
    expect(putObject).not.toHaveBeenCalled();
  });

  it('refuses a file that says it is a PNG but is not', async () => {
    const res = await storeLookPicture(ORG, { ...png, bytes: Buffer.from('not a picture') });
    expect(res).toMatchObject({ ok: false, status: 400 });
    expect(putObject).not.toHaveBeenCalled();
  });

  it('refuses a picture over 1 MB', async () => {
    expect(await storeLookPicture(ORG, { ...png, size: LOGO_MAX_BYTES + 1 })).toEqual({
      ok: false,
      status: 400,
      error: 'That picture is larger than 1 MB. Use a smaller one.',
    });
  });

  it('says so when picture upload is not set up on the server', async () => {
    storageOn = false;
    expect(await storeLookPicture(ORG, png)).toMatchObject({ ok: false, status: 503 });
  });

  it('says so when the file could not be saved', async () => {
    putObject.mockRejectedValue(new Error('r2 down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await storeLookPicture(ORG, png)).toEqual({
      ok: false,
      status: 502,
      error: 'We could not save the picture. Try again.',
    });
  });
});
