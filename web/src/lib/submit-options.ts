export function submitOptions({
  sendAt,
  force,
  forApproval,
  confirm = [],
}: {
  sendAt: string;
  force: boolean;
  forApproval: boolean;
  confirm?: ('duplicate' | 'volume')[];
}): { sendAt?: string; force?: boolean; forApproval?: boolean; confirm?: ('duplicate' | 'volume')[] } {
  return {
    ...(sendAt !== '' ? { sendAt: new Date(sendAt).toISOString() } : {}),
    ...(force ? { force: true } : {}),
    ...(forApproval ? { forApproval: true } : {}),
    ...(confirm.length > 0 ? { confirm } : {}),
  };
}

/** An Operator or Space Admin may choose to submit for approval when the Space does not require it. */
export function mayChooseApproval(space: { myRole?: string | null; approvalMode: boolean } | undefined): boolean {
  return (space?.myRole === 'space_operator' || space?.myRole === 'space_admin') && !space.approvalMode;
}

/** What the last step offers: a send, only a submission for approval, or nothing the person can finish. */
export function sendStepFor(
  space: { myRole?: string | null | undefined; approvalMode: boolean } | undefined,
): 'send' | 'approval' | 'none' {
  if (space?.myRole === 'space_drafter') return space.approvalMode ? 'approval' : 'none';
  return space?.myRole === 'space_viewer' ? 'none' : 'send';
}
