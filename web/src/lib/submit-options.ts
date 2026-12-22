export function submitOptions({
  sendAt,
  force,
  forApproval,
}: {
  sendAt: string;
  force: boolean;
  forApproval: boolean;
}): { sendAt?: string; force?: boolean; forApproval?: boolean } {
  return {
    ...(sendAt !== '' ? { sendAt: new Date(sendAt).toISOString() } : {}),
    ...(force ? { force: true } : {}),
    ...(forApproval ? { forApproval: true } : {}),
  };
}

/** An Operator or Space Admin may choose to submit for approval when the Space does not require it. */
export function mayChooseApproval(space: { myRole?: string | null; approvalMode: boolean } | undefined): boolean {
  return (space?.myRole === 'space_operator' || space?.myRole === 'space_admin') && !space.approvalMode;
}
