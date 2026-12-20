import { describe, it, expect } from 'vitest';
import { onePerOrg, soleOwner } from '../lib/sole-owner.js';

const row = (id: string, orgId: string) => ({ id, orgId });

describe('onePerOrg', () => {
  it('keeps one channel for each organisation that monitors the chat', () => {
    expect(onePerOrg([row('a', 'org-1'), row('b', 'org-2')])).toEqual([row('a', 'org-1'), row('b', 'org-2')]);
  });

  it('returns a single channel when only one organisation monitors the chat', () => {
    expect(onePerOrg([row('a', 'org-1')])).toEqual([row('a', 'org-1')]);
  });

  it('collapses several channels of one organisation to the first', () => {
    expect(onePerOrg([row('a', 'org-1'), row('b', 'org-1'), row('c', 'org-2')])).toEqual([
      row('a', 'org-1'),
      row('c', 'org-2'),
    ]);
  });

  it('returns nothing when no channel monitors the chat', () => {
    expect(onePerOrg([])).toEqual([]);
  });

  it('leaves soleOwner as it was for callers that need one organisation', () => {
    expect(soleOwner([row('a', 'org-1'), row('b', 'org-2')])).toBeUndefined();
  });
});
