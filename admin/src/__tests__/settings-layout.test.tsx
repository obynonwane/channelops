import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminStyles, Card, ReasonFooter, SettingsSection, Table } from '../components/ui';

describe('settings layout', () => {
  it('puts the title and description beside the form', () => {
    const { container } = render(
      <SettingsSection title="Price and billing" description="One price for every workspace.">
        <Card>
          <p>form</p>
        </Card>
      </SettingsSection>,
    );
    const section = container.querySelector('section.ui-ss')!;
    expect(section.children).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Price and billing' })).toBeInTheDocument();
    expect(section.children[1]).toHaveTextContent('form');
  });

  it('keeps the reason and the save button in the card footer, reason as a single line', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <Card
        footer={
          <ReasonFooter value="" onChange={onChange}>
            <button type="button">Save</button>
          </ReasonFooter>
        }
      >
        <p>body</p>
      </Card>,
    );
    const footer = container.querySelector('footer.ui-foot')!;
    const reason = screen.getByLabelText(/^(Reason|Why are you)/);
    expect(reason.tagName).toBe('INPUT');
    expect(footer).toContainElement(reason);
    expect(footer).toContainElement(screen.getByRole('button', { name: 'Save' }));
    await userEvent.type(reason, 'x');
    expect(onChange).toHaveBeenCalledWith('x');
  });

  it('scrolls a wide table inside its card instead of clipping it', () => {
    const { container } = render(
      <Card>
        <Table headers={['A']}>
          <tr>
            <td>1</td>
          </tr>
        </Table>
      </Card>,
    );
    expect(container.querySelector('.ui-table-wrap > table.ui-table')).not.toBeNull();
  });

  it('centres the columns after the first when asked, so headers line up with switches', () => {
    const { container } = render(
      <Table centerColumns headers={['Feature', 'Pro']}>
        <tr>
          <td>a</td>
          <td>b</td>
        </tr>
      </Table>,
    );
    expect(container.querySelector('table.ui-table.ui-table-c')).not.toBeNull();
    const css = render(<AdminStyles />).container.textContent ?? '';
    expect(css).toMatch(/\.ui-table-c th:nth-child\(n\+2\),\.ui-table-c td:nth-child\(n\+2\)\{text-align:center/);
  });

  it('lets the field grid fall to one column in a narrow panel', () => {
    const { container } = render(<AdminStyles />);
    expect(container.textContent).toMatch(/\.ui-grid\{[^}]*auto-fit,minmax\(260px/);
  });
});
