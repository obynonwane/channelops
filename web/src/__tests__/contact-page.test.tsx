import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({ usePathname: () => '/contact', useRouter: () => ({ push: vi.fn() }) }));

import ContactPage from '../app/contact/page';
import { PublicPage } from '../components/PublicLayout';

describe('Contact page', () => {
  it('shows a working support address as a mailto link', () => {
    render(<ContactPage />);
    const link = screen.getByRole('link', { name: 'support@gatrevo.com' });
    expect(link.getAttribute('href')).toBe('mailto:support@gatrevo.com');
  });

  it('tells a person where to stop mail they do not want, and who to tell about abuse', () => {
    render(<ContactPage />);
    expect(screen.getByText('A message you do not want')).toBeTruthy();
    expect(screen.getByText(/Unsubscribe link at the bottom/)).toBeTruthy();
  });

  it('links to the Privacy policy and the Terms of service', () => {
    render(<ContactPage />);
    expect(screen.getAllByRole('link', { name: 'Privacy policy' })[0]?.getAttribute('href')).toBe('/privacy');
    expect(screen.getAllByRole('link', { name: 'Terms of service' })[0]?.getAttribute('href')).toBe('/terms');
  });
});

describe('Public footer', () => {
  it('links Contact to the contact page, not to a mailbox on another domain', () => {
    render(<PublicPage>x</PublicPage>);
    const links = screen.getAllByRole('link', { name: 'Contact' });
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l.getAttribute('href')).toBe('/contact');
  });
});
