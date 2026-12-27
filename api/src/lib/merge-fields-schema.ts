import { z } from 'zod';

const NAME = /^[A-Za-z0-9_]{1,50}$/;
const MAX_FIELDS = 50;

const sourceSchema = z.object({
  source: z.enum(['receiver_field', 'receiver_name', 'message_value', 'as_written']),
  value: z.string().max(1000).optional(),
});

/** Where each `{{name}}` in a message gets its value. Names are stored in lower case. */
export const mergeFieldsSchema = z
  .record(z.string().regex(NAME), sourceSchema)
  .refine((fields) => Object.keys(fields).length <= MAX_FIELDS, {
    message: `Use at most ${MAX_FIELDS} fields in one message.`,
  })
  .refine((fields) => new Set(Object.keys(fields).map((n) => n.toLowerCase())).size === Object.keys(fields).length, {
    message: 'Each field name can be used once, whatever its case.',
  })
  .transform((fields) =>
    Object.fromEntries(Object.entries(fields).map(([name, source]) => [name.toLowerCase(), source])),
  );
