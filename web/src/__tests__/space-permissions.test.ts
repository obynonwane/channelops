import { describe, it, expect } from 'vitest';
import { canCreateSpace, canManageSpace, canRunSpace } from '../lib/space-permissions';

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

describe('canRunSpace and canManageSpace', () => {
  it('lets Operators run a Space but not manage its people and approvals', () => {
    expect(canRunSpace(null, 'space_operator')).toBe(true);
    expect(canManageSpace(null, 'space_operator')).toBe(false);
  });

  it('lets Space Admins and Org Admins do both, and Drafters and Viewers neither', () => {
    for (const [org, role] of [
      [null, 'space_admin'],
      ['org_admin', null],
      ['org_owner', null],
    ] as const) {
      expect(canRunSpace(org, role)).toBe(true);
      expect(canManageSpace(org, role)).toBe(true);
    }
    for (const role of ['space_drafter', 'space_viewer', null]) {
      expect(canRunSpace(null, role)).toBe(false);
      expect(canManageSpace(null, role)).toBe(false);
    }
  });
});
