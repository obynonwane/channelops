import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { addTags } from '../lib/tags';
import { TagsField } from '../components/TagsField';

describe('addTags', () => {
  it('trims, drops blanks and repeats whatever the capitals, and stops at 20 tags of 40 characters', () => {
    expect(addTags(['West'], ' west ; east,, ')).toEqual(['West', 'east']);
    expect(addTags([], 'x'.repeat(50))).toEqual(['x'.repeat(40)]);
    const full = Array.from({ length: 20 }, (_, i) => `t${i}`);
    expect(addTags(full, 'more')).toEqual(full);
  });
});

describe('TagsField', () => {
  const suggestions = [
    { tag: 'validators', count: 3 },
    { tag: 'west', count: 2 },
  ];

  it('adds a typed tag on Enter and on a comma', () => {
    const onChange = vi.fn();
    render(<TagsField value={[]} onChange={onChange} suggestions={[]} />);
    const input = screen.getByLabelText('Add a tag');
    fireEvent.change(input, { target: { value: 'west-coast' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['west-coast']);
    fireEvent.change(input, { target: { value: 'east,' } });
    expect(onChange).toHaveBeenLastCalledWith(['east']);
  });

  it('offers tags already used in the Space, except those already added, and adds one on a click', () => {
    const onChange = vi.fn();
    render(<TagsField value={['west']} onChange={onChange} suggestions={suggestions} />);
    expect(screen.queryByRole('button', { name: 'west' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'validators' }));
    expect(onChange).toHaveBeenCalledWith(['west', 'validators']);
  });

  it('removes a tag', () => {
    const onChange = vi.fn();
    render(<TagsField value={['a', 'b']} onChange={onChange} suggestions={[]} />);
    fireEvent.click(screen.getByLabelText('Remove a'));
    expect(onChange).toHaveBeenCalledWith(['b']);
  });
});
