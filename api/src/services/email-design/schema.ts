import { z } from 'zod';
import { blockImageAddresses, blocksSchema } from './blocks.js';
import { hexColour, imageAddress, plainText } from './primitives.js';

export { MARKER_TEXT_MESSAGE, hexColour } from './primitives.js';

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
  blocks: blocksSchema.default([]),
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
    blocks: [],
  };
}

/** Every image address a design uses. */
export function imageAddressesOf(design: DesignContent): string[] {
  return [
    ...[design.logoUrl, design.header.imageUrl, design.footer.imageUrl].filter((u): u is string => u !== null),
    ...blockImageAddresses(design.blocks),
  ];
}
