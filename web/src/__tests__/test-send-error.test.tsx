import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TestSendError } from '../components/TestSendError';

describe('TestSendError', () => {
  it('links to Channels when there is no test channel, even inside a wrapped message', () => {
    render(<TestSendError message="Error: Make one of your channels a test channel first." />);
    expect(screen.getByRole('link', { name: 'Go to Channels' }).getAttribute('href')).toBe('/channels');
  });

  it('shows other errors as they are, with no link', () => {
    render(<TestSendError message="Test send failed" />);
    expect(screen.getByText('Test send failed')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
