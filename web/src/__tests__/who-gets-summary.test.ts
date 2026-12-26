import { describe, it, expect } from 'vitest';
import { formatBlockReason, whoGetsSummary } from '../lib/who-gets-summary';

const base = { mode: 'channels', audienceCount: 0, channelCount: 0, everyoneCount: 0 } as const;

describe('whoGetsSummary', () => {
  it('asks to choose when nothing is picked', () => {
    expect(whoGetsSummary({ ...base })).toBe('Choose who gets this');
    expect(whoGetsSummary({ ...base, mode: 'audiences' })).toBe('Choose who gets this');
  });

  it('counts channels, one or many', () => {
    expect(whoGetsSummary({ ...base, channelCount: 1 })).toBe('Sending to 1 channel');
    expect(whoGetsSummary({ ...base, channelCount: 3 })).toBe('Sending to 3 channels');
  });

  it('counts audiences, one or many', () => {
    expect(whoGetsSummary({ ...base, mode: 'audiences', audienceCount: 1 })).toBe('Sending to 1 audience');
    expect(whoGetsSummary({ ...base, mode: 'audiences', audienceCount: 2 })).toBe('Sending to 2 audiences');
  });

  it('says everyone, with the number of channels when it is known', () => {
    expect(whoGetsSummary({ ...base, mode: 'all', everyoneCount: 5 })).toBe('Sending to everyone (5 channels)');
    expect(whoGetsSummary({ ...base, mode: 'all', everyoneCount: 1 })).toBe('Sending to everyone (1 channel)');
    expect(whoGetsSummary({ ...base, mode: 'all' })).toBe('Sending to everyone');
  });
});

describe('formatBlockReason', () => {
  const on = { loading: false, noChannel: false, hasTitleAndMessage: true, canFormat: false };

  it('says nothing when the button is on or the page is busy', () => {
    expect(formatBlockReason({ ...on, canFormat: true })).toBeNull();
    expect(formatBlockReason({ ...on, loading: true, hasTitleAndMessage: false })).toBeNull();
  });

  it('asks to connect a channel when the Space has none', () => {
    expect(formatBlockReason({ ...on, noChannel: true })).toBe('Connect a channel first');
  });

  it('asks for a title and a message when one is missing', () => {
    expect(formatBlockReason({ ...on, hasTitleAndMessage: false })).toBe('Add a title and a message first');
  });

  it('says nothing when only the choice of who gets it is missing (the summary says it)', () => {
    expect(formatBlockReason(on)).toBeNull();
  });
});
