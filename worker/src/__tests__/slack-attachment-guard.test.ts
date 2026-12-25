import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPostMessage, mockFilesUploadV2 } = vi.hoisted(() => ({
  mockPostMessage: vi.fn(),
  mockFilesUploadV2: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['chat'] = { postMessage: mockPostMessage };
    this['filesUploadV2'] = mockFilesUploadV2;
  }),
}));
vi.mock('../db/index.js', () => ({ decryptSecret: (s: string) => `decrypted:${s}` }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendSlackMessage } from '../senders/slack.js';

describe('Slack attachments from a private address', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPostMessage.mockResolvedValue({ ok: true, ts: '1.1' });
    mockFilesUploadV2.mockResolvedValue({ ok: true });
  });

  it.each(['https://169.254.169.254/latest/meta-data/', 'https://127.0.0.1/secret.pdf', 'https://10.0.0.5/a.pdf'])(
    'is never fetched: %s',
    async (url) => {
      mockFetch.mockResolvedValue({ ok: true, arrayBuffer: async () => Buffer.from('secret').buffer });
      const result = await sendSlackMessage('enc:token', 'C1', { title: 'T', text: 'B', attachmentUrls: [url] });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(mockFilesUploadV2).not.toHaveBeenCalled();
      expect(result.note).toContain('did not arrive');
    },
  );
});
