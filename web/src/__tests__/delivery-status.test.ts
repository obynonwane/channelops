import { describe, it, expect } from 'vitest';
import { deliveryStatusLabel, isFailedDelivery } from '../lib/delivery-status';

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
});
