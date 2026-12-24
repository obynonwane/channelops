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
  source: 'S',
  emailSubject: '',
  emailDomainId: '',
  attachmentUrls: [],
  sendTo: { mode: 'all' as const, audienceIds: [], channelIds: [] },
};

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue({ announcement: { id: 'new' } });
  update.mockResolvedValue({});
});

describe('saving a draft with a campaign', () => {
  it('creates the draft in the chosen campaign', async () => {
    await saveDraft(null, { ...fields, campaignId: 'c1' });
    expect(create.mock.calls[0]![0]).toMatchObject({ campaignId: 'c1' });
  });

  it('sends no campaign when none is chosen', async () => {
    await saveDraft(null, { ...fields, campaignId: '' });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('campaignId');
  });

  it('sends the campaign on an update only when it changed', async () => {
    await saveDraft('d1', { ...fields, campaignId: 'c2', campaignWas: 'c1' });
    expect(update.mock.calls[0]![1]).toMatchObject({ campaignId: 'c2' });
    update.mockClear();
    await saveDraft('d1', { ...fields, campaignId: 'c2', campaignWas: 'c2' });
    expect(update.mock.calls[0]![1]).not.toHaveProperty('campaignId');
  });

  it('takes the draft out of its campaign when the choice is cleared', async () => {
    await saveDraft('d1', { ...fields, campaignId: '', campaignWas: 'c1' });
    expect(update.mock.calls[0]![1]).toMatchObject({ campaignId: null });
  });
});

describe('saving a draft with a chosen bot', () => {
  it('creates the draft with the choice, and sends none when nothing is chosen', async () => {
    await saveDraft(null, { ...fields, via: { telegram: 'b1' } });
    expect(create.mock.calls[0]![0]).toMatchObject({ viaConnections: { telegram: 'b1' } });
    await saveDraft(null, { ...fields, via: {} });
    expect(create.mock.calls[1]![0]).not.toHaveProperty('viaConnections');
  });

  it('always sends the choice on an update, so clearing it is saved', async () => {
    await saveDraft('d1', { ...fields, via: {} });
    expect(update.mock.calls[0]![1]).toMatchObject({ viaConnections: {} });
  });
});
