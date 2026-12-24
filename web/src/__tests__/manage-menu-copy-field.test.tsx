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
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    open();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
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
    await Promise.resolve();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });
});
