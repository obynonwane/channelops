import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WhatIsThis } from '../components/WhatIsThis';

describe('WhatIsThis', () => {
  it('shows one line and opens the longer text in place', () => {
    render(
      <WhatIsThis line="A segment is a saved filter.">
        <p>It does not send anything.</p>
      </WhatIsThis>,
    );
    expect(screen.getByText(/A segment is a saved filter\./)).toBeTruthy();
    expect(screen.queryByText('It does not send anything.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'What is this for?' }));
    expect(screen.getByText('It does not send anything.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'What is this for?' }));
    expect(screen.queryByText('It does not send anything.')).toBeNull();
  });
});
