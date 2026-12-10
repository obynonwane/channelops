export const CREDIT_TYPES = ['email', 'sms', 'whatsapp', 'line', 'viber', 'ai'] as const;
export type CreditType = (typeof CREDIT_TYPES)[number];

export type CreditBucket = 'allowance' | 'topup';

export type CreditReason =
  | 'allowance_reset'
  | 'allowance_expiry'
  | 'purchase'
  | 'spend'
  | 'refund'
  | 'transfer_in'
  | 'transfer_out'
  | 'gift'
  | 'seat_removed'
  | 'hold'
  | 'hold_release';
