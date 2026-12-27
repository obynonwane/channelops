import { beforeEach, describe, expect, it, vi } from 'vitest';

const scanBuffer = vi.fn();
const scannerConfigured = vi.fn();
const putObject = vi.fn();
const storageConfigured = vi.fn();
const recordInboundAttachment = vi.fn();

vi.mock('../lib/virus-scan.js', () => ({ scanBuffer, scannerConfigured }));
vi.mock('../lib/object-storage.js', () => ({ putObject, storageConfigured }));
vi.mock('../repositories/inbound-email-attachments.js', () => ({ recordInboundAttachment }));

const { keepAttachments } = await import('../services/inbound-email/attachments.js');

const where = { orgId: 'org-1', inboundEmailId: 'ie-1', providerMessageId: 'pm-1' };
const file = (id: string, filename: string, size: number | null = 10) => ({
  id,
  filename,
  contentType: 'application/pdf',
  size,
});
const downloadAttachment = vi.fn();
const inbound = { parse: vi.fn(), fetch: vi.fn(), downloadAttachment };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  scannerConfigured.mockReturnValue(true);
  storageConfigured.mockReturnValue(true);
  scanBuffer.mockResolvedValue('clean');
  downloadAttachment.mockResolvedValue(Buffer.from('%PDF-'));
});

const recorded = () => recordInboundAttachment.mock.calls.map((c) => c[3] as Record<string, unknown>);

describe('keeping the files of a received email', () => {
  it('stores a clean file under the organisation and records it', async () => {
    await keepAttachments({} as never, inbound, where, [file('a1', 'proof 1.pdf')]);
    const key = putObject.mock.calls[0]![0] as string;
    expect(key).toBe('inbound/org-1/ie-1/a1/proof_1.pdf');
    expect(recorded()).toEqual([
      expect.objectContaining({ scan: 'clean', r2Key: key, filename: 'proof 1.pdf', size: 5 }),
    ]);
  });

  it('keeps an infected file out of storage and records that it was infected', async () => {
    scanBuffer.mockResolvedValue('infected');
    await keepAttachments({} as never, inbound, where, [file('a1', 'invoice.pdf')]);
    expect(putObject).not.toHaveBeenCalled();
    expect(recorded()).toEqual([expect.objectContaining({ scan: 'infected' })]);
    expect(recorded()[0]).not.toHaveProperty('r2Key');
  });

  it('keeps nothing when no scanner answered, rather than trusting an unscanned file', async () => {
    scanBuffer.mockResolvedValue('unavailable');
    await keepAttachments({} as never, inbound, where, [file('a1', 'a.pdf')]);
    expect(putObject).not.toHaveBeenCalled();
    expect(recorded()).toEqual([expect.objectContaining({ scan: 'skipped' })]);
  });

  it.each([
    ['no scanner is set up', () => scannerConfigured.mockReturnValue(false)],
    ['storage is not set up', () => storageConfigured.mockReturnValue(false)],
  ])('does not even download when %s', async (_name, arrange) => {
    arrange();
    await keepAttachments({} as never, inbound, where, [file('a1', 'a.pdf')]);
    expect(downloadAttachment).not.toHaveBeenCalled();
    expect(recorded()).toEqual([expect.objectContaining({ scan: 'skipped' })]);
  });

  it('skips a blocked type without downloading it', async () => {
    await keepAttachments({} as never, inbound, where, [file('a1', 'setup.EXE'), file('a2', 'run.js')]);
    expect(downloadAttachment).not.toHaveBeenCalled();
    expect(recorded().map((r) => r['scan'])).toEqual(['skipped', 'skipped']);
  });

  it('skips the files that push the total over 10 MB, and keeps the ones before', async () => {
    const mb = 1024 * 1024;
    await keepAttachments({} as never, inbound, where, [file('a1', 'a.pdf', 6 * mb), file('a2', 'b.pdf', 6 * mb)]);
    expect(downloadAttachment).toHaveBeenCalledTimes(1);
    expect(recorded().map((r) => r['scan'])).toEqual(['clean', 'skipped']);
  });

  it('never fails the reply because one file could not be fetched', async () => {
    downloadAttachment.mockRejectedValueOnce(new Error('gone'));
    await expect(
      keepAttachments({} as never, inbound, where, [file('a1', 'a.pdf'), file('a2', 'b.pdf')]),
    ).resolves.toBeUndefined();
    expect(recorded().map((r) => r['scan'])).toEqual(['skipped', 'clean']);
  });
});
