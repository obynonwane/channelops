import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const list = vi.fn();
const preview = vi.fn();
const sigGet = vi.fn();
const sigSave = vi.fn();
const sigRemove = vi.fn();
vi.mock('../lib/email-designs-api', async (original) => ({
  ...(await original<typeof import('../lib/email-designs-api')>()),
  emailSignature: {
    get: (...a: unknown[]) => sigGet(...a),
    save: (...a: unknown[]) => sigSave(...a),
    remove: (...a: unknown[]) => sigRemove(...a),
  },
  emailDesigns: { list: (...a: unknown[]) => list(...a), preview: (...a: unknown[]) => preview(...a) },
}));
vi.mock('next/link', () => ({
  default: ({ children }: { children: React.ReactNode }) => <a href="/designs">{children}</a>,
}));

import EmailDesignChoice from '../components/EmailDesignChoice';

const content = { version: 1, font: 'sans', colors: {}, logoUrl: null, header: {}, footer: {} };
const designs = [
  { id: 'd1', spaceId: 's1', name: 'Plain', content },
  { id: 'd2', spaceId: 's1', name: 'Launch', content },
];
const base = { spaceId: 's1', designId: '', signature: '', subject: 'Hi', bodyText: 'Body' };

beforeEach(() => {
  vi.resetAllMocks();
  list.mockResolvedValue({ designs });
  sigGet.mockResolvedValue({ signature: null });
  preview.mockResolvedValue({ html: '<p>x</p>', text: 'x', bytes: 10, warnings: [], tooLarge: false });
});

describe('choosing an email design', () => {
  it('offers the standard look and the Space’s designs, and shows no sign-off box until one is chosen', async () => {
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} onChange={onChange} />);
    const group = await screen.findByRole('radiogroup', { name: 'Email design' });
    await waitFor(() =>
      expect(
        within(group)
          .getAllByRole('radio')
          .map((r) => r.getAttribute('aria-label')),
      ).toEqual(['Standard look', 'Plain', 'Launch']),
    );
    expect(screen.queryByLabelText(/Sign-off/)).toBeNull();
    fireEvent.click(within(group).getByRole('radio', { name: /Launch/ }));
    expect(onChange).toHaveBeenCalledWith({ designId: 'd2', signature: '' });
  });

  it('shows the sign-off box once a design is chosen, and reports what is typed', async () => {
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} designId="d1" onChange={onChange} />);
    const box = await screen.findByLabelText(/Sign-off/);
    fireEvent.change(box, { target: { value: 'Ada' } });
    expect(onChange).toHaveBeenCalledWith({ designId: 'd1', signature: 'Ada' });
  });

  it('drops a chosen design that is not in this Space’s list', async () => {
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} designId="gone" signature="Ada" onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ designId: '', signature: 'Ada' }));
  });

  it('asks for a preview once, not on every render, after it is opened', async () => {
    render(<EmailDesignChoice {...base} designId="d1" onChange={vi.fn()} />);
    fireEvent.click(await screen.findByText('See how the email will look'));
    await waitFor(() => expect(preview).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 1300));
    expect(preview.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('suggests making a design when the Space has none', async () => {
    list.mockResolvedValue({ designs: [] });
    render(<EmailDesignChoice {...base} onChange={vi.fn()} />);
    expect(await screen.findByText('Make a design')).toBeTruthy();
  });

  it("keeps a draft's own design when the saved design is gone, and shows it as chosen", async () => {
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} designId="kept" signature="Ada" onChange={onChange} />);
    expect(await screen.findByText('The design this draft already has')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Sign-off/)).toBeTruthy();
    expect(screen.queryByText('See how the email will look')).toBeNull();
  });

  it('does not drop the choice when the list could not be loaded, or has more than one page', async () => {
    list.mockRejectedValueOnce(new Error('down'));
    const onChange = vi.fn();
    const { unmount } = render(<EmailDesignChoice {...base} designId="d1" onChange={onChange} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).not.toHaveBeenCalled();
    unmount();
    list.mockResolvedValueOnce({ designs: [], nextCursor: 'more' });
    render(<EmailDesignChoice {...base} designId="d1" onChange={onChange} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('waits for the new Space’s list before judging the design when the Space changes', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<EmailDesignChoice {...base} designId="" onChange={onChange} />);
    await screen.findByText('Manage designs');
    rerender(<EmailDesignChoice {...base} spaceId="s2" designId="d9" onChange={onChange} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).toHaveBeenCalledWith({ designId: '', signature: '' });
    expect(list).toHaveBeenLastCalledWith('s2');
  });

  it('folds the list to the chosen design after a pick, and opens it again on request', async () => {
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} onChange={onChange} />);
    const group = await screen.findByRole('radiogroup', { name: 'Email design' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Launch' }));
    expect(screen.queryByRole('radiogroup')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Change the design/ }));
    expect(screen.getByRole('radiogroup', { name: 'Email design' })).toBeTruthy();
  });

  it('searches the designs by name and says when none match', async () => {
    render(<EmailDesignChoice {...base} onChange={vi.fn()} />);
    const box = await screen.findByLabelText('Search your designs');
    fireEvent.change(box, { target: { value: 'laun' } });
    const group = screen.getByRole('radiogroup', { name: 'Email design' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.getAttribute('aria-label')),
    ).toEqual(['Launch']);
    fireEvent.change(box, { target: { value: 'zzz' } });
    expect(screen.getByText('No design has that name.')).toBeTruthy();
  });
});

describe('a saved sign-off', () => {
  it('fills the box from the saved sign-off', async () => {
    sigGet.mockResolvedValue({ signature: 'Best,\nAda' });
    const onChange = vi.fn();
    render(<EmailDesignChoice {...base} designId="d1" onChange={onChange} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use my saved sign-off' }));
    expect(onChange).toHaveBeenCalledWith({ designId: 'd1', signature: 'Best,\nAda' });
  });

  it('saves what is typed, then offers to forget it', async () => {
    sigSave.mockResolvedValue({ signature: 'Ada' });
    sigRemove.mockResolvedValue({ ok: true });
    render(<EmailDesignChoice {...base} designId="d1" signature="Ada" onChange={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save this as my sign-off' }));
    await waitFor(() => expect(sigSave).toHaveBeenCalledWith('Ada'));
    fireEvent.click(await screen.findByRole('button', { name: 'Forget my saved sign-off' }));
    await waitFor(() => expect(sigRemove).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Forget my saved sign-off' })).toBeNull());
  });

  it('says why a save did not work', async () => {
    sigSave.mockRejectedValue(new Error('Too long.'));
    render(<EmailDesignChoice {...base} designId="d1" signature="Ada" onChange={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save this as my sign-off' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Too long.');
  });
});
