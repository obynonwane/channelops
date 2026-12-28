import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EmailPreviewFrame from '../components/EmailPreviewFrame';

describe('the email preview', () => {
  it('shows the email in a sandbox, so nothing in it can run', () => {
    render(<EmailPreviewFrame html="<p>Hi</p><script>alert(1)</script>" />);
    const frame = screen.getByTitle('How the email will look') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('srcdoc')).toContain('<p>Hi</p>');
  });

  it('switches between a computer and a phone width', () => {
    render(<EmailPreviewFrame html="<p>Hi</p>" />);
    const frame = screen.getByTitle('How the email will look') as HTMLIFrameElement;
    expect(frame.style.width).toBe('640px');
    fireEvent.click(screen.getByText('Phone'));
    expect(frame.style.width).toBe('375px');
    expect(screen.getByText('Phone').getAttribute('aria-pressed')).toBe('true');
  });

  it('shows each warning in words', () => {
    render(<EmailPreviewFrame html="<p>Hi</p>" warnings={['This email is getting large.']} />);
    expect(screen.getByText('This email is getting large.')).toBeTruthy();
  });
});
