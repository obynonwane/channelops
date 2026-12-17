export const OPERATOR_ONLY = 'You need permission to send in this space.';

/** Props for a button the api refuses to anyone who cannot send in the space. An older api that does not say is allowed. */
export function operatorGate(announcement: { canOperate?: boolean } | null): { disabled: boolean; title?: string } {
  return announcement?.canOperate === false ? { disabled: true, title: OPERATOR_ONLY } : { disabled: false };
}
