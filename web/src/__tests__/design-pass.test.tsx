import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ManageMenu from '../components/ManageMenu';
import LookPictureField from '../components/LookPictureField';

afterEach(cleanup);

describe('ManageMenu look', () => {
  const items = [
    { key: 'a', label: 'Edit', onSelect: () => {} },
    { key: 'b', label: 'Delete', danger: true, onSelect: () => {} },
  ];

  it('draws the arrow as a picture, not a text character', () => {
    render(<ManageMenu items={items} />);
    const button = screen.getByRole('button', { name: /Manage/ });
    expect(button.textContent).not.toContain('▾');
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it('puts a line above the first dangerous action', () => {
    render(<ManageMenu items={items} />);
    fireEvent.click(screen.getByRole('button', { name: /Manage/ }));
    const line = screen.getByRole('separator');
    expect(line.nextElementSibling?.textContent).toBe('Delete');
  });

  it('draws no line when nothing is dangerous', () => {
    render(<ManageMenu items={[items[0]!]} />);
    fireEvent.click(screen.getByRole('button', { name: /Manage/ }));
    expect(screen.queryByRole('separator')).toBeNull();
  });
});

describe('LookPictureField address', () => {
  it('keeps the address box folded away until it is asked for', () => {
    render(<LookPictureField value="" onChange={() => {}} upload={async () => ''} addressLabel="Picture address" />);
    expect(screen.queryByLabelText('Picture address')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Or paste a picture address' }));
    expect(screen.getByLabelText('Picture address')).toBeTruthy();
  });

  it('shows an empty-state icon, not wrapped words', () => {
    render(<LookPictureField value="" onChange={() => {}} upload={async () => ''} addressLabel="Picture address" />);
    expect(screen.queryByText('No picture')).toBeNull();
    expect(screen.getByRole('img', { name: 'No picture yet' })).toBeTruthy();
  });

  it('opens the address box when an address is already set', () => {
    render(
      <LookPictureField
        value="https://cdn.test/x.png"
        onChange={() => {}}
        upload={async () => ''}
        addressLabel="Picture address"
      />,
    );
    expect((screen.getByLabelText('Picture address') as HTMLInputElement).value).toBe('https://cdn.test/x.png');
  });

  it('opens the address box when there is nowhere to upload to', () => {
    render(<LookPictureField value="" onChange={() => {}} upload={null} addressLabel="Picture address" />);
    expect(screen.getByLabelText('Picture address')).toBeTruthy();
  });
});
