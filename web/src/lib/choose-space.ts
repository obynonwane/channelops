import type { DirectorySpace } from './api';

const DAY_MS = 24 * 60 * 60 * 1000;

export type SpaceAction = 'continue' | 'join' | 'ask' | 'waiting' | 'resend';

export const ROLE_LABELS: Record<string, string> = {
  space_admin: 'Space Admin',
  space_operator: 'Operator',
  space_drafter: 'Drafter',
  space_viewer: 'Viewer',
};

export function roleLabel(role: string | null | undefined): string {
  return role ? (ROLE_LABELS[role] ?? role) : '';
}

export function spaceAction(space: DirectorySpace, now: number): SpaceAction {
  if (space.isMember) return 'continue';
  if (space.myRequest) {
    return now - new Date(space.myRequest.lastNotifiedAt).getTime() >= DAY_MS ? 'resend' : 'waiting';
  }
  return space.openToJoin ? 'join' : 'ask';
}

/** The Spaces the person already belongs to, those they were added to by someone else first. */
export function yourSpaces(spaces: DirectorySpace[]): DirectorySpace[] {
  return spaces.filter((s) => s.isMember).sort((a, b) => Number(!!b.addedByName) - Number(!!a.addedByName));
}

export function otherSpaces(spaces: DirectorySpace[]): DirectorySpace[] {
  return spaces.filter((s) => !s.isMember);
}
