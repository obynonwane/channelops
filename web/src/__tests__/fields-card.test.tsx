import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FieldsCard, closeSavedName } from '../components/FieldsCard';

const props = {
  title: '',
  source: '',
  emailSubject: '',
  sources: {},
  saved: ['renewal_date'],
  onChange: () => {},
  onAdd: () => {},
};

describe('closeSavedName', () => {
  it('suggests a saved field a letter or two away', () => {
    expect(closeSavedName('renewl_date', ['renewal_date'])).toBe('renewal_date');
  });
  it('picks the closest and is stricter with short names', () => {
    expect(closeSavedName('renewl_date', ['renewal_data', 'renewal_date'])).toBe('renewal_date');
    expect(closeSavedName('vp', ['id'])).toBeNull();
  });
  it('suggests nothing for a saved name or a far one', () => {
    expect(closeSavedName('renewal_date', ['renewal_date'])).toBeNull();
    expect(closeSavedName('offer', ['renewal_date'])).toBeNull();
  });
});

describe('FieldsCard', () => {
  it('shows nothing when the message has no fields and none are saved', () => {
    const { container } = render(<FieldsCard {...props} saved={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each field used, with its fallback, and picks a saved field by default', () => {
    render(<FieldsCard {...props} source="Hi {{first_name|there}}, renew {{renewal_date}}" />);
    expect(screen.getByText('{{first_name}}')).toBeTruthy();
    expect(screen.getByText('If empty: “there”')).toBeTruthy();
    expect((screen.getByLabelText('Where {{renewal_date}} gets its words') as HTMLSelectElement).value).toBe(
      'receiver_field',
    );
    expect((screen.getByLabelText('Where {{first_name}} gets its words') as HTMLSelectElement).value).toBe(
      'as_written',
    );
  });

  it('says built-in names are filled in for you and offers no choice', () => {
    render(<FieldsCard {...props} source="Hi {{partner_name}}" />);
    expect(screen.getByText('Filled in for you.')).toBeTruthy();
    expect(screen.queryByLabelText('Where {{partner_name}} gets its words')).toBeNull();
  });

  it('suggests the saved field for a typo', () => {
    render(<FieldsCard {...props} source="{{renewl_date}}" />);
    expect(screen.getByText(/Did you mean \{\{renewal_date\}\}\?/)).toBeTruthy();
  });

  it('reports a chosen source and the words for everyone', () => {
    const onChange = vi.fn();
    render(<FieldsCard {...props} source="{{offer}}" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Where {{offer}} gets its words'), { target: { value: 'message_value' } });
    expect(onChange).toHaveBeenCalledWith({ offer: { source: 'message_value', value: '' } });
  });

  it('adds a saved field to the message from its chip', () => {
    const onAdd = vi.fn();
    render(<FieldsCard {...props} onAdd={onAdd} />);
    fireEvent.click(screen.getByText('{{renewal_date}}'));
    expect(onAdd).toHaveBeenCalledWith('renewal_date');
  });
});
