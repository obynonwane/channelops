const LABELS: Record<string, string> = {
  sent: 'Sent',
  pending: 'Sending',
  failed: 'Failed',
  permanently_failed: 'Failed',
  skipped: 'Skipped',
};

export function deliveryStatusLabel(status: string): string {
  return LABELS[status] ?? status;
}

/** A send the system gave up on is still a failed send to the operator. */
export function isFailedDelivery(status: string): boolean {
  return status === 'failed' || status === 'permanently_failed';
}
