import { describe, it, expect, vi, beforeEach } from 'vitest';

const create = vi.fn();
const update = vi.fn();
vi.mock('../lib/api', () => ({
  announcements: { create: (...a: unknown[]) => create(...a), update: (...a: unknown[]) => update(...a) },
}));

import { saveDraft } from '../lib/save-draft';

const fields = {
  spaceId: 's1',
  title: 'T',
  source: 'Hi {{name}}',
  emailSubject: '',
  emailDomainId: '',
  attachmentUrls: [],
  sendTo: { mode: 'all' as const, audienceIds: [], channelIds: [] },
};
const sources = { name: { source: 'receiver_name' as const } };

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue({ announcement: { id: 'new' } });
  update.mockResolvedValue({});
});

describe('saving a draft with message fields', () => {
  it('creates the draft with the chosen sources', async () => {
    await saveDraft(null, { ...fields, mergeFields: sources });
    expect(create.mock.calls[0]![0]).toMatchObject({ mergeFields: sources });
  });

  it('sends no sources when none are chosen', async () => {
    await saveDraft(null, { ...fields, mergeFields: {} });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('mergeFields');
  });

  it('updates the sources, including clearing them', async () => {
    await saveDraft('d1', { ...fields, mergeFields: sources });
    expect(update.mock.calls[0]![1]).toMatchObject({ mergeFields: sources });
    update.mockClear();
    await saveDraft('d1', { ...fields, mergeFields: {} });
    expect(update.mock.calls[0]![1]).toMatchObject({ mergeFields: {} });
  });
});

describe('saving a draft with an email design', () => {
  it('creates the draft with the design and the sign-off, and none when no design is chosen', async () => {
    await saveDraft(null, { ...fields, emailDesignId: 'd1', emailSignature: 'Ada' });
    expect(create.mock.calls[0]![0]).toMatchObject({ emailDesignId: 'd1', emailSignature: 'Ada' });
    create.mockClear();
    await saveDraft(null, { ...fields, emailDesignId: '', emailSignature: 'Ada' });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('emailDesignId');
    expect(create.mock.calls[0]![0]).not.toHaveProperty('emailSignature');
  });

  it('updates the design and sign-off, clears the design when none is chosen, and says nothing when the page holds none', async () => {
    await saveDraft('d1', { ...fields, emailDesignId: 'x', emailSignature: 'Ada' });
    expect(update.mock.calls[0]![1]).toMatchObject({ emailDesignId: 'x', emailSignature: 'Ada' });
    update.mockClear();
    await saveDraft('d1', { ...fields, emailDesignId: '', emailSignature: 'Ada' });
    expect(update.mock.calls[0]![1]).toMatchObject({ emailDesignId: null });
    expect(update.mock.calls[0]![1]).not.toHaveProperty('emailSignature');
    update.mockClear();
    await saveDraft('d1', fields);
    expect(update.mock.calls[0]![1]).not.toHaveProperty('emailDesignId');
  });
});
