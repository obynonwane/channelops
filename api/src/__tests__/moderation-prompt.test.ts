import { describe, it, expect } from 'vitest';
import { moderationPrompt } from '../lib/moderation-prompt.js';

describe('moderationPrompt', () => {
  it('says merge fields are normal and carries the message', () => {
    const prompt = moderationPrompt('Hi {{name|friend}}, renew on {{renewal_date}}.');
    expect(prompt).toContain('merge fields written {{name}} or {{name|fallback}}');
    expect(prompt).toContain('is not a sign of spam');
    expect(prompt).toContain('Hi {{name|friend}}, renew on {{renewal_date}}.');
  });

  it('sends at most the first 2000 characters of the message', () => {
    const prompt = moderationPrompt('a'.repeat(2500));
    expect(prompt.endsWith('a'.repeat(2000))).toBe(true);
    expect(prompt).not.toContain('a'.repeat(2001));
  });
});
