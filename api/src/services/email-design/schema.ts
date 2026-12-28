import { z } from 'zod';

export const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1A2B3C.');

const imageAddress = z
  .string()
  .max(2000)
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'An image must have a secure web address.');

export const MARKER_TEXT_MESSAGE = 'Please leave out text between double percent signs, such as %%NAME%%.';
const plainText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/%%[A-Z_]+%%/.test(value), MARKER_TEXT_MESSAGE);

const band = z.object({
  text: plainText(500),
  background: hexColour.nullable(),
  imageUrl: imageAddress.nullable(),
  textColor: hexColour.nullable(),
});

export const designContentSchema = z.object({
  version: z.literal(1),
  font: z.enum(['sans', 'serif']),
  colors: z.object({ page: hexColour, card: hexColour, accent: hexColour, text: hexColour }),
  logoUrl: imageAddress.nullable(),
  header: band,
  footer: band,
});
export type DesignContent = z.infer<typeof designContentSchema>;

export const signatureSchema = plainText(1000);

/** What an announcement keeps: its own copy of the design, and the sign-off the sender typed for this email. */
export const emailDesignSnapshotSchema = z.object({
  design: designContentSchema,
  signature: signatureSchema,
});
export type EmailDesignSnapshot = z.infer<typeof emailDesignSnapshotSchema>;

export function defaultDesign(): DesignContent {
  return {
    version: 1,
    font: 'sans',
    colors: { page: '#F4F2EE', card: '#FFFFFF', accent: '#C84000', text: '#2A2824' },
    logoUrl: null,
    header: { text: '', background: null, imageUrl: null, textColor: null },
    footer: { text: '', background: null, imageUrl: null, textColor: null },
  };
}

/** Every image address a design uses. */
export function imageAddressesOf(design: DesignContent): string[] {
  return [design.logoUrl, design.header.imageUrl, design.footer.imageUrl].filter((u): u is string => u !== null);
}
