import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageContainer } from '../components/PageContainer';
import { PageHeader } from '../components/PageHeader';

describe('PageContainer', () => {
  it('caps the width at 1120, centres the content and gives every page the same side padding', () => {
    render(
      <PageContainer>
        <p>hello</p>
      </PageContainer>,
    );
    const box = screen.getByText('hello').parentElement as HTMLElement;
    expect(box.style.maxWidth).toBe('1120px');
    expect(box.className).toContain('md:px-10');
    expect(box.style.marginLeft).toBe('auto');
    expect(box.style.marginRight).toBe('auto');
  });

  it('takes another width and keeps the page padding it is given', () => {
    render(
      <PageContainer maxWidth={720} style={{ padding: 32 }}>
        <p>narrow</p>
      </PageContainer>,
    );
    const box = screen.getByText('narrow').parentElement as HTMLElement;
    expect(box.style.maxWidth).toBe('720px');
    expect(box.style.padding).toBe('32px');
  });
});

describe('PageHeader', () => {
  it('marks a page Optional only when asked', () => {
    const { rerender } = render(<PageHeader title="Partners" optional />);
    expect(screen.getByText('Optional')).toBeTruthy();
    rerender(<PageHeader title="Channels" />);
    expect(screen.queryByText('Optional')).toBeNull();
  });
});
