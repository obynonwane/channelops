import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmptyState, ReasonField, Stat, Table, TextArea } from '@/components/ui';

describe('admin building blocks', () => {
  it('shows an empty state with its title and what to do', () => {
    render(<EmptyState title="Nothing here yet">Add one to get started.</EmptyState>);
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.getByText('Add one to get started.')).toBeTruthy();
  });

  it('renders every table header and its rows', () => {
    render(
      <Table headers={['Name', 'State']}>
        <tr>
          <td>Acme</td>
          <td>On</td>
        </tr>
      </Table>,
    );
    expect(screen.getByText('Name')).toBeTruthy();
    expect(screen.getByText('State')).toBeTruthy();
    expect(screen.getByText('Acme')).toBeTruthy();
  });

  it('makes the reason a single line and reports what is typed', async () => {
    const onChange = vi.fn();
    render(<ReasonField value="" onChange={onChange} />);
    const box = screen.getByLabelText(/Reason|Why are you/);
    expect(box.tagName).toBe('INPUT');
    await userEvent.type(box, 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('shows a stat and a plain text area', () => {
    render(
      <>
        <Stat label="Total orgs" value={16} sub="all trial" />
        <TextArea aria-label="Notes" defaultValue="hello" />
      </>,
    );
    expect(screen.getByText('Total orgs')).toBeTruthy();
    expect(screen.getByText('16')).toBeTruthy();
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('hello');
  });
});
