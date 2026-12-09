import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import Markdown from '../components/Markdown';

const html = (source: string) => render(<Markdown source={source} />).container;

describe('Markdown', () => {
  it('renders bold and italic', () => {
    const c = html('A **bold** and an *italic* word');
    expect(c.querySelector('strong')?.textContent).toBe('bold');
    expect(c.querySelector('em')?.textContent).toBe('italic');
  });

  it('renders bullet and numbered lists', () => {
    const c = html('- one\n- two\n\n1. first\n2. second');
    expect([...c.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['one', 'two']);
    expect([...c.querySelectorAll('ol li')].map((li) => li.textContent)).toEqual(['first', 'second']);
  });

  it('renders a link that opens in a new tab without giving the page to the target', () => {
    const a = html('See [the plan](https://example.com/plan)').querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://example.com/plan');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('does not link an address that is not http, https or mailto', () => {
    const c = html('[click](javascript:alert(1))');
    expect(c.querySelector('a')).toBeNull();
    expect(c.textContent).toContain('click');
  });

  it('shows HTML as text and never runs it', () => {
    const c = html('<script>alert(1)</script> and <b>x</b>');
    expect(c.querySelector('script')).toBeNull();
    expect(c.querySelector('b')).toBeNull();
    expect(c.textContent).toContain('<script>alert(1)</script>');
  });

  it('keeps paragraphs and line breaks', () => {
    const c = html('first\nsame paragraph\n\nsecond');
    expect(c.querySelectorAll('p')).toHaveLength(2);
    expect(c.querySelector('p br')).not.toBeNull();
  });
});
