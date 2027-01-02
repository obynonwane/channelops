import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import NotFound from '../app/not-found';

describe('page not found', () => {
  it('says the page does not exist and points to the menu', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByText(/Use the menu on the left/)).toBeInTheDocument();
  });
});
