/** Plain words for what customers see in billing. Credit types are stored as `email`, `sms` and so on. */
const CREDIT_LABELS: Record<string, string> = {
  email: 'Emails',
  sms: 'Texts',
  whatsapp: 'WhatsApp messages',
  line: 'Line messages',
  viber: 'Viber messages',
  ai: 'AI help',
};

const CREDIT_PHRASES: Record<string, string> = {
  email: 'emails',
  sms: 'texts',
  whatsapp: 'WhatsApp messages',
  line: 'Line messages',
  viber: 'Viber messages',
  ai: 'AI help',
};

/** The same label inside a sentence, so names such as WhatsApp keep their capitals. */
export const creditPhrase = (type: string): string => CREDIT_PHRASES[type] ?? type;

export const creditLabel = (type: string): string => CREDIT_LABELS[type] ?? type;

export function money(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export type PublicPricing = {
  seatPriceCents: number;
  monthlyCents: number;
  annualCents: number;
  annualDiscountMonths: number;
  allowances: Record<string, number>;
  packs: Array<{ id: string; creditType: string; name: string; credits: number; priceCents: number }>;
};
