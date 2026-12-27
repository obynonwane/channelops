import { z } from 'zod';

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;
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
  .transform((fields) =>
    Object.fromEntries(Object.entries(fields).map(([name, source]) => [name.toLowerCase(), source])),
  );
