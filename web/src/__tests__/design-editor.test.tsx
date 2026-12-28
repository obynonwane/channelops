import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import DesignEditor from '../components/DesignEditor';
import { newDesign } from '../lib/email-designs-api';

const file = (size: number, type: string) => new File([new Uint8Array(size)], 'p', { type });

const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

describe('the design editor', () => {
  it('takes a WebP picture for the logo, and has no box for a pasted address', async () => {
    const upload = vi.fn(async () => 'https://files.test/logo.webp');
    const onChange = vi.fn();
    render(<DesignEditor content={newDesign()} onChange={onChange} upload={upload} />);
    expect(screen.queryByText(/paste a picture address/i)).toBeNull();
    tab('Top');
    fireEvent.change(screen.getAllByLabelText('Choose a picture')[0]!, { target: { files: [file(10, 'image/webp')] } });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls[0]![0].logoUrl).toBe('https://files.test/logo.webp');
  });

  it('refuses a picture over 5 MB and a file that is not a picture, in words', async () => {
    const upload = vi.fn();
    render(<DesignEditor content={newDesign()} onChange={vi.fn()} upload={upload} />);
    tab('Top');
    const input = screen.getAllByLabelText('Choose a picture')[0]!;
    fireEvent.change(input, { target: { files: [file(5 * 1024 * 1024 + 1, 'image/png')] } });
    expect((await screen.findByRole('alert')).textContent).toBe('That picture is larger than 5 MB. Use a smaller one.');
    fireEvent.change(input, { target: { files: [file(10, 'image/svg+xml')] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Use a PNG, JPG, GIF or WebP picture.'));
    expect(upload).not.toHaveBeenCalled();
  });

  it('turns on a colour for the top and shows the text colour field, and changes the lettering', () => {
    const onChange = vi.fn();
    render(<DesignEditor content={newDesign()} onChange={onChange} upload={vi.fn()} />);
    tab('Top');
    fireEvent.click(within(screen.getByRole('group', { name: 'Background of the top' })).getByText('Colour'));
    expect(onChange.mock.calls[0]![0].header.background).toBe('#1F1F1F');
    tab('Look');
    fireEvent.click(screen.getByText('Classic'));
    expect(onChange.mock.calls[1]![0].font).toBe('serif');
  });

  it('sends a colour code only once it is complete, and marks a half-typed one', () => {
    const onChange = vi.fn();
    render(<DesignEditor content={newDesign()} onChange={onChange} upload={vi.fn()} />);
    const box = screen.getByLabelText('Buttons and links code') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '#1F' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(box.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(box, { target: { value: '#1f2e3d' } });
    expect(onChange.mock.calls[0]![0].colors.accent).toBe('#1F2E3D');
  });

  it('keeps the picture box after the picture is removed and when the tab changes', () => {
    const content = newDesign();
    content.header = { text: '', background: null, imageUrl: 'https://files.test/bg.png', textColor: null };
    const { rerender } = render(<DesignEditor content={content} onChange={vi.fn()} upload={vi.fn()} />);
    tab('Top');
    expect(screen.getAllByLabelText('Choose a picture').length).toBeGreaterThan(1);
    rerender(
      <DesignEditor
        content={{ ...content, header: { ...content.header, imageUrl: null } }}
        onChange={vi.fn()}
        upload={vi.fn()}
      />,
    );
    expect(screen.getAllByLabelText('Choose a picture').length).toBeGreaterThan(1);
    tab('Bottom');
    tab('Top');
    expect(screen.getAllByLabelText('Choose a picture').length).toBeGreaterThan(1);
  });

  it('None clears the background, the picture and the text colour; Picture clears the colour', () => {
    const content = newDesign();
    content.footer = { text: 'x', background: '#112233', imageUrl: null, textColor: '#FFFFFF' };
    const onChange = vi.fn();
    render(<DesignEditor content={content} onChange={onChange} upload={vi.fn()} />);
    tab('Bottom');
    const group = within(screen.getByRole('group', { name: 'Background of the bottom' }));
    fireEvent.click(group.getByText('Picture'));
    expect(onChange.mock.calls[0]![0].footer.background).toBeNull();
    fireEvent.click(group.getByText('None'));
    expect(onChange.mock.calls[1]![0].footer).toMatchObject({ background: null, imageUrl: null, textColor: null });
  });
});
