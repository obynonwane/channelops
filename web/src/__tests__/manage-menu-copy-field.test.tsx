import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ManageMenu from '../components/ManageMenu';
import CopyField from '../components/CopyField';

afterEach(cleanup);

describe('ManageMenu', () => {
  it('opens a list, runs the picked action and closes', () => {
    const run = vi.fn();
    render(<ManageMenu items={[{ key: 'a', label: 'Do it', onSelect: run }]} />);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Manage/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Do it' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and on a click elsewhere', () => {
    render(<ManageMenu items={[{ key: 'a', label: 'Do it', onSelect: () => {} }]} />);
    const open = () => fireEvent.click(screen.getByRole('button', { name: /Manage/ }));
    open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('ManageMenu keyboard', () => {
  const two = [
    { key: 'a', label: 'First', onSelect: () => {} },
    { key: 'b', label: 'Second', onSelect: () => {} },
  ];

  it('focuses the first item, moves with the arrow keys and returns to the button on Escape', () => {
    render(<ManageMenu items={two} />);
    const button = screen.getByRole('button', { name: /Manage/ });
    fireEvent.click(button);
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'First' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Second' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'First' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe('CopyField', () => {
  it('copies the value and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CopyField label="Redirect URL" value="https://x.test/cb" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith('https://x.test/cb');
  });

  it('keeps saying Copy when the browser refuses', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    render(<CopyField label="Redirect URL" value="v" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByText(/Could not copy/)).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });
});
