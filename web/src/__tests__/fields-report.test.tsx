import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const fields = vi.fn();
vi.mock('../lib/api', () => ({ announcements: { fields: (...a: unknown[]) => fields(...a) } }));

import { FieldsReport } from '../components/FieldsReport';

describe('FieldsReport', () => {
  it('shows nothing when the message has no fields', async () => {
    fields.mockResolvedValue({ total: 2, fields: [], samples: [] });
    const { container } = render(<FieldsReport announcementId="a1" />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it('warns who has no value and what they will see', async () => {
    fields.mockResolvedValue({
      total: 2,
      fields: [
        { name: 'renewal_date', source: 'receiver_field', fallback: 'soon', missing: 1, missingNames: ['Grace'] },
      ],
      samples: [{ label: 'Ada', values: { renewal_date: '12 March 2027' } }],
    });
    render(<FieldsReport announcementId="a1" />);
    expect(await screen.findByText(/1 person has no value for \{\{renewal_date\}\} \(Grace\)/)).toBeTruthy();
    expect(screen.getByText(/They will see “soon”/)).toBeTruthy();
    expect(screen.getByText(/renewal_date → 12 March 2027/)).toBeTruthy();
  });

  it('says so when the check could not be made', async () => {
    fields.mockRejectedValue(new Error('down'));
    render(<FieldsReport announcementId="a1" />);
    expect(await screen.findByText(/We could not check the message fields/)).toBeTruthy();
  });

  it('says everyone has a value when nobody lacks one', async () => {
    fields.mockResolvedValue({
      total: 1,
      fields: [{ name: 'offer', source: 'message_value', fallback: null, missing: 0, missingNames: [] }],
      samples: [],
    });
    render(<FieldsReport announcementId="a1" />);
    expect(await screen.findByText(/Everyone has a value for every field/)).toBeTruthy();
  });
});
