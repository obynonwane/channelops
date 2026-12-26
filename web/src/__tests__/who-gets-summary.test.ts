import { describe, it, expect } from 'vitest';
import { whoGetsSummary } from '../lib/who-gets-summary';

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
