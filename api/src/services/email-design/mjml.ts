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

/** Behind a picture with no colour chosen: dark, so the light text is readable while the picture loads or when it is blocked. */
const IMAGE_FALLBACK = '#1F1F1F';

export const lines = (text: string) => esc(text.trim()).replace(/\n/g, '<br>');

type Band = DesignContent['header'];

const backgroundImage = (url: string | null) =>
  url ? ` background-url="${esc(url)}" background-size="cover" background-repeat="no-repeat"` : '';

const logoTag = (logo: { url: string; name: string } | null) =>
  logo
    ? `<mj-image src="${esc(logo.url)}" alt="${esc(logo.name)}" width="160px" align="left" padding="0 0 10px" />`
    : '';

const bandText = (text: string, color: string) =>
  text.trim()
    ? `<mj-text color="${color}" font-size="15px" font-weight="600" padding="0 0 6px">${lines(text)}</mj-text>`
    : '';

const bandNote = (note: string, color: string) =>
  note ? `<mj-text color="${color}" font-size="12px" line-height="1.6" padding="0">${note}</mj-text>` : '';

/** The header or the footer: a colour or an image behind an optional logo and text. */
export function bandSection(band: Band, page: string, logo: { url: string; name: string } | null, note = ''): string {
  if (!band.text.trim() && !band.imageUrl && !logo && !note) return '';
  const background = band.background ?? (band.imageUrl ? IMAGE_FALLBACK : page);
  const color = band.textColor ?? contrastOn(background);
  const content = logoTag(logo) + bandText(band.text, color) + bandNote(note, color);
  return `<mj-section background-color="${background}"${backgroundImage(band.imageUrl)} padding="20px 24px"><mj-column>${content}</mj-column></mj-section>`;
}
