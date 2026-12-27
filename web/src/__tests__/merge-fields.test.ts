import { describe, it, expect } from 'vitest';
import { findFields } from '../lib/merge-fields';

describe('findFields', () => {
  it('lists names in order of first use, lower case, with the first fallback', () => {
    expect(findFields('Hi {{First_Name|there}}, {{ renewal_date }} {{first_name|x}}')).toEqual([
      { name: 'first_name', fallback: 'there' },
      { name: 'renewal_date', fallback: null },
    ]);
  });

  it('ignores braces that are not a field', () => {
    expect(findFields('{ one } {{ }} {{a b}} {{-x}}')).toEqual([]);
  });

  it('allows a name that starts with a digit and a fallback with a bar', () => {
    expect(findFields('{{2024_goal|a|b}}')).toEqual([{ name: '2024_goal', fallback: 'a|b' }]);
  });
});
