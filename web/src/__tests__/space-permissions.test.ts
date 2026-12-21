import { describe, it, expect } from 'vitest';
import { canCreateSpace } from '../lib/space-permissions';

const space = (id: string, name: string, myRole = 'space_operator') => ({ id, name, myRole });

describe('canCreateSpace', () => {
  it('is true for org owners and admins, and for anyone who can send in a Space', () => {
    expect(canCreateSpace('org_owner', [])).toBe(true);
    expect(canCreateSpace('org_admin', [])).toBe(true);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_operator')])).toBe(true);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_admin')])).toBe(true);
  });

  it('is false for drafters and viewers', () => {
    expect(canCreateSpace(null, [space('s1', 'A', 'space_drafter')])).toBe(false);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_viewer')])).toBe(false);
    expect(canCreateSpace(null, [])).toBe(false);
  });
});
