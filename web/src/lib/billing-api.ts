import { req } from './api';

export type BillingState = 'trial' | 'active' | 'cancelling' | 'canceled' | 'payment_failed' | 'read_only';

export type BillingSummary = {
  state: BillingState;
  seats: number;
  trialEndsAt: string | null;
  paymentFailedAt: string | null;
  readOnlyAt: string | null;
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
