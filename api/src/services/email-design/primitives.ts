import { z } from 'zod';

export const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1A2B3C.');

export const imageAddress = z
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
export const plainText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/%%[A-Z_]+%%/.test(value), MARKER_TEXT_MESSAGE);
