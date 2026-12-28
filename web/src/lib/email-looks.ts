import { emptyBand, type DesignContent } from './email-designs-api';

export type EmailLook = { key: string; name: string; blurb: string; content: DesignContent };

const look = (
  key: string,
  name: string,
  blurb: string,
  font: DesignContent['font'],
  colors: DesignContent['colors'],
): EmailLook => ({
  key,
  name,
  blurb,
  content: { version: 1, font, colors, logoUrl: null, header: emptyBand(), footer: emptyBand() },
});

/** Starting points: each is a finished palette with readable text, so a new design begins beautiful. */
export const EMAIL_LOOKS: EmailLook[] = [
  look('editorial', 'Editorial', 'Warm paper, classic lettering', 'serif', {
    page: '#F1ECE3',
    card: '#FFFDF9',
    accent: '#8A2B1C',
    text: '#2A2420',
  }),
  look('midnight', 'Midnight', 'Deep navy with a touch of gold', 'sans', {
    page: '#0F1729',
    card: '#FFFFFF',
    accent: '#9A6B12',
    text: '#1B2336',
  }),
  look('clean', 'Clean slate', 'Light, crisp and modern', 'sans', {
    page: '#EEF2F7',
    card: '#FFFFFF',
    accent: '#2F5BEA',
    text: '#0F172A',
  }),
  look('forest', 'Forest', 'Calm greens, classic lettering', 'serif', {
    page: '#E6EDE5',
    card: '#FBFCFA',
    accent: '#2D5A43',
    text: '#1C2A22',
  }),
  look('sunrise', 'Sunrise', 'Warm and friendly', 'sans', {
    page: '#FBEEE4',
    card: '#FFFFFF',
    accent: '#D9472B',
    text: '#2B1C16',
  }),
  look('mono', 'Monochrome', 'Black and white, sharp', 'sans', {
    page: '#E9E9E9',
    card: '#FFFFFF',
    accent: '#111111',
    text: '#111111',
  }),
];
