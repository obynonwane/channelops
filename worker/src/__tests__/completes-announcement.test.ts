/** A manual retry of one channel must not re-announce the whole send (webhook and admin email). */
import { describe, it, expect } from 'vitest';
import { completesAnnouncement } from '../lib/announcement-completion.js';

describe('completesAnnouncement', () => {
  it('is true for a live send', () => {
    expect(completesAnnouncement({ env: 'live' })).toBe(true);
  });
  it('is false for a test send', () => {
    expect(completesAnnouncement({ env: 'test' })).toBe(false);
  });
  it('is false for a manual retry', () => {
    expect(completesAnnouncement({ env: 'live', manual: true })).toBe(false);
  });
});
