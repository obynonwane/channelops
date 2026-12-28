import { esc } from '../email-layout.js';
import type { DesignContent } from './schema.js';

export const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
export const SERIF = "Georgia,'Times New Roman',serif";

const channel = (hex: string, from: number) => parseInt(hex.slice(from, from + 2), 16) / 255;
const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** White or near-black text, whichever reads better on the colour. */
export function contrastOn(background: string): string {
  const luminance =
    0.2126 * linear(channel(background, 1)) +
    0.7152 * linear(channel(background, 3)) +
    0.0722 * linear(channel(background, 5));
  return luminance > 0.4 ? '#1A1A1A' : '#FFFFFF';
}

/** A colour a fraction of the way from one to the other, for quiet borders and small print that sit well on any palette. */
export function mix(from: string, to: string, amount: number): string {
  const part = (start: number) => {
    const a = parseInt(from.slice(start, start + 2), 16);
    const b = parseInt(to.slice(start, start + 2), 16);
    return Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(1)}${part(3)}${part(5)}`.toUpperCase();
}

/** Behind a picture with no colour chosen: dark, so the light text is readable while the picture loads or when it is blocked. */
const IMAGE_FALLBACK = '#1F1F1F';

export const lines = (text: string) => esc(text.trim()).replace(/\n/g, '<br>');

type Band = DesignContent['header'];

const backgroundImage = (url: string | null) =>
  url ? ` background-url="${esc(url)}" background-size="cover" background-repeat="no-repeat"` : '';

const logoTag = (logo: { url: string; name: string } | null) =>
  logo
    ? `<mj-image src="${esc(logo.url)}" alt="${esc(logo.name)}" width="150px" align="center" padding="0 0 14px" />`
    : '';

const bandText = (text: string, color: string) =>
  text.trim()
    ? `<mj-text align="center" color="${color}" font-size="12px" font-weight="600" letter-spacing="0.16em" text-transform="uppercase" line-height="1.7" padding="0 0 4px">${lines(text)}</mj-text>`
    : '';

const bandNote = (note: string, color: string) =>
  note
    ? `<mj-text align="center" color="${color}" font-size="12px" line-height="1.7" padding="6px 0 0">${note}</mj-text>`
    : '';

const bandTextColor = (band: Band, background: string, page: string) =>
  band.background || band.imageUrl ? contrastOn(background) : mix(contrastOn(page), page, 0.45);

/** The header or the footer: a colour or an image behind an optional logo and text, centred. */
export function bandSection(band: Band, page: string, logo: { url: string; name: string } | null, note = ''): string {
  if (!band.text.trim() && !band.imageUrl && !logo && !note) return '';
  const background = band.background ?? (band.imageUrl ? IMAGE_FALLBACK : page);
  const color = band.textColor ?? bandTextColor(band, background, page);
  const content = logoTag(logo) + bandText(band.text, color) + bandNote(note, color);
  return `<mj-section background-color="${background}"${backgroundImage(band.imageUrl)} padding="28px 32px"><mj-column>${content}</mj-column></mj-section>`;
}
