import { describe, it, expect } from 'vitest';
import { sendSummary } from '../lib/send-summary';

const base = { mode: 'channels', audienceCount: 0, channelCount: 0, everyoneCount: 0 } as const;

describe('sendSummary', () => {
  it('asks to choose when nothing is picked', () => {
    expect(sendSummary({ ...base })).toBe('Choose who gets this');
    expect(sendSummary({ ...base, mode: 'audiences' })).toBe('Choose who gets this');
  });

  it('counts channels, one or many', () => {
    expect(sendSummary({ ...base, channelCount: 1 })).toBe('Sending to 1 channel');
    expect(sendSummary({ ...base, channelCount: 3 })).toBe('Sending to 3 channels');
  });

  it('counts audiences, one or many', () => {
    expect(sendSummary({ ...base, mode: 'audiences', audienceCount: 1 })).toBe('Sending to 1 audience');
    expect(sendSummary({ ...base, mode: 'audiences', audienceCount: 2 })).toBe('Sending to 2 audiences');
  });

  it('says everyone, with the number of channels when it is known', () => {
    expect(sendSummary({ ...base, mode: 'all', everyoneCount: 5 })).toBe('Sending to everyone (5 channels)');
    expect(sendSummary({ ...base, mode: 'all', everyoneCount: 1 })).toBe('Sending to everyone (1 channel)');
    expect(sendSummary({ ...base, mode: 'all' })).toBe('Sending to everyone');
  });
});
