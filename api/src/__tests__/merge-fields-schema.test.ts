import { describe, it, expect } from 'vitest';
import { mergeFieldsSchema } from '../lib/merge-fields-schema.js';

describe('mergeFieldsSchema', () => {
  it('stores names in lower case', () => {
    const parsed = mergeFieldsSchema.parse({ First_Name: { source: 'receiver_name' } });
    expect(Object.keys(parsed)).toEqual(['first_name']);
  });

  it('accepts a value written on the message', () => {
    expect(mergeFieldsSchema.parse({ offer: { source: 'message_value', value: '10% off' } })).toEqual({
      offer: { source: 'message_value', value: '10% off' },
    });
  });

  it.each([
    ['a name that starts with a dash', { '-a': { source: 'receiver_name' } }],
    ['a name with a space', { 'a b': { source: 'receiver_name' } }],
    ['a name longer than 50 characters', { [`a${'b'.repeat(50)}`]: { source: 'receiver_name' } }],
    ['an unknown source', { a: { source: 'nope' } }],
    ['a value over 1000 characters', { a: { source: 'message_value', value: 'x'.repeat(1001) } }],
  ])('refuses %s', (_label, input) => {
    expect(mergeFieldsSchema.safeParse(input).success).toBe(false);
  });

  it('refuses two names that differ only by case', () => {
    expect(
      mergeFieldsSchema.safeParse({ Name: { source: 'receiver_name' }, name: { source: 'as_written' } }).success,
    ).toBe(false);
  });

  it('refuses more than 50 fields', () => {
    const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`f${i}`, { source: 'as_written' }]));
    expect(mergeFieldsSchema.safeParse(many).success).toBe(false);
  });
});
