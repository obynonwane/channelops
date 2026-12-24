import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import MoreWays from '../components/MoreWays';

afterEach(cleanup);

describe('MoreWays', () => {
  it('folds its content away until opened, and keeps what was typed when closed again', () => {
    render(
      <MoreWays label="More ways to connect">
        <input aria-label="note" />
      </MoreWays>,
    );
    const toggle = screen.getByRole('button', { name: /More ways to connect/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByLabelText('note').closest('[hidden]')).not.toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText('note').closest('[hidden]')).toBeNull();
    fireEvent.change(screen.getByLabelText('note'), { target: { value: 'kept' } });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect((screen.getByLabelText('note') as HTMLInputElement).value).toBe('kept');
  });
});
