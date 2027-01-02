import { describe, it, expect } from 'vitest';
import { sendSummary } from '../lib/send-summary';
import { deliveryMarker, deliveryStatusLabel, isFailedDelivery } from '../lib/delivery-status';

describe('delivery status', () => {
  it('reads a send the system gave up on as Failed, not by its internal name', () => {
    expect(deliveryStatusLabel('permanently_failed')).toBe('Failed');
    expect(isFailedDelivery('permanently_failed')).toBe(true);
    expect(isFailedDelivery('failed')).toBe(true);
  });

  it('labels the other states in plain words', () => {
    expect(deliveryStatusLabel('sent')).toBe('Sent');
    expect(deliveryStatusLabel('pending')).toBe('Sending');
    expect(deliveryStatusLabel('skipped')).toBe('Skipped');
    expect(isFailedDelivery('sent')).toBe(false);
  });

  it('says a WhatsApp send is waiting for the partner to reply', () => {
    expect(deliveryStatusLabel('waiting')).toBe('Waiting for reply');
  });

  it('shows the furthest mark a sent message has reached', () => {
    expect(deliveryStatusLabel('sent', { deliveredAt: '2027-01-02T10:00:00Z' })).toBe('Delivered');
    expect(deliveryStatusLabel('sent', { deliveredAt: '2027-01-02T10:00:00Z', readAt: '2027-01-02T10:05:00Z' })).toBe(
      'Read',
    );
    expect(deliveryStatusLabel('failed', { readAt: '2027-01-02T10:05:00Z' })).toBe('Failed');
  });

  it('does not call waiting deliveries a shortfall in the send summary', () => {
    expect(sendSummary({ sent: 0, failed: 0, total: 3, waiting: 3 })).toEqual({
      tone: 'success',
      text: 'Sent to 0 of 3 channels, 3 waiting for a reply',
    });
    expect(sendSummary({ sent: 1, failed: 1, total: 3, waiting: 1 }).tone).toBe('warning');
  });

  it('picks the marker from the furthest state a delivery has reached', () => {
    expect(deliveryMarker('skipped')).toBe('skipped');
    expect(deliveryMarker('pending')).toBe('waiting');
    expect(deliveryMarker('waiting')).toBe('waiting');
    expect(deliveryMarker('sent')).toBe('sent');
    expect(deliveryMarker('sent', { deliveredAt: '2027-01-02T10:00:00Z' })).toBe('delivered');
    expect(deliveryMarker('sent', { deliveredAt: '2027-01-02T10:00:00Z', readAt: '2027-01-02T10:05:00Z' })).toBe(
      'read',
    );
    expect(deliveryMarker('permanently_failed')).toBe('failed');
  });
});
