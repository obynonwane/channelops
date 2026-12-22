import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, renderHook, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  get: vi.fn(),
  recipients: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../lib/api', () => ({ announcements: api }));

import DraftControls from '../components/DraftControls';
import { useDraftToContinue } from '../lib/use-draft-to-continue';
import { saveDraft } from '../lib/save-draft';
import { sendStepFor } from '../lib/submit-options';

beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));
afterEach(cleanup);

const draft = {
  id: 'a1',
  title: 'Q4 update',
  source: 'Hello',
  status: 'draft',
  spaceId: 's1',
  canDraft: true,
  emailSubject: 'Subject',
  emailDomainId: 'd1',
  attachmentUrls: ['https://files.example.test/a.pdf'],
};

const recipients = {
  mode: 'channels' as const,
  audienceIds: [],
  channelIds: ['c1'],
  count: 1,
  channels: [{ id: 'c1', name: 'alpha', platform: 'slack', workspaceName: null, audiences: [] }],
};

describe('the Continue button on a draft', () => {
  it('opens the draft in the compose page', () => {
    render(<DraftControls id="a1" title="T" source="S" onSaved={() => undefined} onDeleted={() => undefined} />);
    const link = screen.getByRole('link', { name: 'Continue' });
    expect(link.getAttribute('href')).toBe('/announcements/new?draftId=a1');
  });
});

describe('loading a draft into the compose page', () => {
  it('does nothing without a draft id', () => {
    const { result } = renderHook(() => useDraftToContinue(null));
    expect(result.current.state).toBe('none');
    expect(api.get).not.toHaveBeenCalled();
  });

  it('gives the fields and the recipients of the draft, with channel names', async () => {
    api.get.mockResolvedValue({ announcement: draft });
    api.recipients.mockResolvedValue(recipients);
    const { result } = renderHook(() => useDraftToContinue('a1'));
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.draft).toMatchObject({
      id: 'a1',
      spaceId: 's1',
      title: 'Q4 update',
      source: 'Hello',
      emailSubject: 'Subject',
      emailDomainId: 'd1',
      attachmentUrls: ['https://files.example.test/a.pdf'],
      sendTo: { mode: 'channels', audienceIds: [], channelIds: ['c1'] },
      channels: [{ id: 'c1', name: 'alpha', platform: 'slack' }],
    });
  });

  it.each([
    ['is not found', () => api.get.mockRejectedValue(new Error('Not found'))],
    ['was already sent', () => api.get.mockResolvedValue({ announcement: { ...draft, status: 'sent' } })],
    [
      'may not be edited by this person',
      () => api.get.mockResolvedValue({ announcement: { ...draft, canDraft: false } }),
    ],
  ])('says it is unavailable when the draft %s', async (_name, arrange) => {
    arrange();
    api.recipients.mockResolvedValue(recipients);
    const { result } = renderHook(() => useDraftToContinue('a1'));
    await waitFor(() => expect(result.current.state).toBe('unavailable'));
    expect(result.current.draft).toBeUndefined();
  });
});

describe('a draft that fails to load for another reason', () => {
  it('says it could not be opened, not that it is gone', async () => {
    api.get.mockResolvedValue({ announcement: draft });
    api.recipients.mockRejectedValue(new Error('Network down'));
    const { result } = renderHook(() => useDraftToContinue('a1'));
    await waitFor(() => expect(result.current.state).toBe('failed'));
  });
});

describe('saving a draft before it is formatted', () => {
  const fields = {
    spaceId: 's1',
    title: 'T',
    source: 'S',
    emailSubject: '',
    emailDomainId: '',
    attachmentUrls: [] as string[],
    sendTo: { mode: 'all' as const, audienceIds: [], channelIds: [] },
  };

  it('creates the draft the first time, and chooses recipients only when not everyone', async () => {
    api.create.mockResolvedValue({ announcement: { id: 'new1' } });
    const id = await saveDraft(null, { ...fields, sendTo: { mode: 'audiences', audienceIds: ['x'], channelIds: [] } });
    expect(id).toBe('new1');
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith('new1', { audienceMode: 'audiences', audienceIds: ['x'], channelIds: [] });
  });

  it('updates the same draft when it already exists, and never creates another', async () => {
    api.update.mockResolvedValue({ announcement: {} });
    const id = await saveDraft('a1', fields);
    expect(id).toBe('a1');
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({
        title: 'T',
        source: 'S',
        emailSubject: null,
        emailDomainId: null,
        attachmentUrls: [],
        audienceMode: 'all',
      }),
    );
  });
});

describe('the last step for each role', () => {
  it.each([
    ['space_admin', false, 'send'],
    ['space_operator', true, 'send'],
    [null, false, 'send'],
    ['space_drafter', true, 'approval'],
    ['space_drafter', false, 'none'],
    ['space_viewer', false, 'none'],
  ])('%s with approval %s gets %s', (myRole, approvalMode, expected) => {
    expect(sendStepFor({ myRole, approvalMode })).toBe(expected);
  });

  it('treats a missing Space as send', () => {
    expect(sendStepFor(undefined)).toBe('send');
  });
});
