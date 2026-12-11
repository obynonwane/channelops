import { describe, expect, it } from 'vitest';
import { creditLabel, money } from '../lib/billing-format';

describe('billing words and money', () => {
  it('shows whole dollars without cents and other amounts with two decimals', () => {
    expect(money(1000)).toBe('$10');
    expect(money(833)).toBe('$8.33');
    expect(money(0)).toBe('$0');
    expect(money(123456)).toBe('$1,234.56');
  });

  it('names credits in plain words and falls back to the stored name', () => {
    expect(creditLabel('sms')).toBe('Texts');
    expect(creditLabel('ai')).toBe('AI help');
    expect(creditLabel('telex')).toBe('telex');
  });
});
