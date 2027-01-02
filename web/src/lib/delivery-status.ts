const LABELS: Record<string, string> = {
  sent: 'Sent',
  pending: 'Sending',
  waiting: 'Waiting for reply',
  failed: 'Failed',
  permanently_failed: 'Failed',
  skipped: 'Skipped',
};

export function deliveryStatusLabel(
  status: string,
  marks?: { deliveredAt?: string | null; readAt?: string | null },
): string {
  if (status === 'sent' && marks?.readAt) return 'Read';
  if (status === 'sent' && marks?.deliveredAt) return 'Delivered';
  return LABELS[status] ?? status;
}

/** A send the system gave up on is still a failed send to the operator. */
export function isFailedDelivery(status: string): boolean {
  return status === 'failed' || status === 'permanently_failed';
}

export type DeliveryMarker = 'waiting' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';

/** Which Sako status marker a delivery shows: an open ring while it waits or sends, filled once it has arrived. */
export function deliveryMarker(
  status: string,
  marks?: { deliveredAt?: string | null; readAt?: string | null },
): DeliveryMarker {
  if (isFailedDelivery(status)) return 'failed';
  if (status === 'skipped') return 'skipped';
  if (status === 'waiting' || status === 'pending') return 'waiting';
  if (status !== 'sent') return 'sent';
  if (marks?.readAt) return 'read';
  return marks?.deliveredAt ? 'delivered' : 'sent';
}
