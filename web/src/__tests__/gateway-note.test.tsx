import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import GatewayNote from '../components/GatewayNote';

describe('GatewayNote', () => {
  it('says replies may be slow while the live feed is down', () => {
    render(<GatewayNote gateway="down" />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Replies may take a few minutes to show. We are reconnecting.',
    );
  });

  it('asks for Message Content Intent when it is off', () => {
    render(<GatewayNote gateway="needs-intent" />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Turn on Message Content Intent in the Discord developer portal',
    );
  });

  it.each([['live' as const], [undefined]])('shows nothing for %s', (gateway) => {
    const { container } = render(<GatewayNote gateway={gateway} />);
    expect(container).toBeEmptyDOMElement();
  });
});
