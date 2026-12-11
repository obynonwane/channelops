import { req } from './api';
import type { PublicPricing } from './billing-format';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

export async function fetchPricing(): Promise<PublicPricing> {
  const res = await fetch(`${BASE}/api/pricing`);
  if (!res.ok) throw new Error('Prices could not be loaded.');
  return (await res.json()) as PublicPricing;
}

export type BillingState = 'trial' | 'active' | 'cancelling' | 'canceled' | 'payment_failed' | 'read_only';

export type BillingSummary = {
  state: BillingState;
  plan: string;
  seats: number;
  trialEndsAt: string | null;
  paymentFailedAt: string | null;
  readOnlyAt: string | null;
  /** Set while the trial clock waits for a WhatsApp or SMS approval. */
  trialPause: { reason: string; daysLeft: number } | null;
  canPay: boolean;
  hasSavedMethod: boolean;
  nextChargeCents: number | null;
  subscription: {
    interval: 'month' | 'year';
    seats: number;
    unitPriceCents: number;
    periodStart: string;
    periodEnd: string;
    cancelAtPeriodEnd: boolean;
    status: string;
  } | null;
};

export type CustomerInvoice = {
  id: string;
  kind: string;
  status: string;
  interval: string;
  seats: number;
  amountCents: number;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  paidAt: string | null;
};

export const subscriptionApi = {
  summary: () => req<BillingSummary>('/api/subscription'),
  invoices: () => req<{ invoices: CustomerInvoice[] }>('/api/subscription/invoices'),
  checkout: (interval: 'month' | 'year') =>
    req<{ url: string }>('/api/subscription/checkout', { method: 'POST', body: JSON.stringify({ interval }) }),
  pay: () => req<{ url: string }>('/api/subscription/pay', { method: 'POST' }),
  paymentMethod: () => req<{ url: string }>('/api/subscription/payment-method', { method: 'POST' }),
  cancel: () => req<{ ok: boolean }>('/api/subscription/cancel', { method: 'POST' }),
  resume: () => req<{ ok: boolean }>('/api/subscription/resume', { method: 'POST' }),
};
