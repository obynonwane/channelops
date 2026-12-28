import { describe, it, expect } from 'vitest';
import { EMAIL_LOOKS } from '../lib/email-looks';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const lum = (hex: string) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('the starting looks', () => {
  it('have unique names and keys, valid colours, and a version the api accepts', () => {
    expect(new Set(EMAIL_LOOKS.map((l) => l.name)).size).toBe(EMAIL_LOOKS.length);
    expect(new Set(EMAIL_LOOKS.map((l) => l.key)).size).toBe(EMAIL_LOOKS.length);
    for (const l of EMAIL_LOOKS) {
      expect(l.content.version).toBe(1);
      for (const c of Object.values(l.content.colors)) expect(c).toMatch(HEX);
    }
  });

  it('keep the message text readable on the card, and the button readable on its colour', () => {
    for (const l of EMAIL_LOOKS) {
      const { card, text, accent } = l.content.colors;
      expect(ratio(text, card), l.name).toBeGreaterThanOrEqual(7);
      expect(ratio(accent, card), `${l.name} link on card`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('start with no logo, picture or text, so nothing of ours is sent in a customer’s name', () => {
    for (const l of EMAIL_LOOKS) {
      expect(l.content.logoUrl).toBeNull();
      expect(l.content.header).toMatchObject({ text: '', imageUrl: null, background: null });
      expect(l.content.footer).toMatchObject({ text: '', imageUrl: null, background: null });
    }
  });
});
