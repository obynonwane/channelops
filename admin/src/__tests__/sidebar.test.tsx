import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Sidebar } from '../components/sidebar';

const props = { appName: 'ChannelOps', isSuper: true, roleLabel: 'Super Admin' };

describe('sidebar', () => {
  it('marks only the page you are on', () => {
    render(<Sidebar {...props} pathname="/whatsapp-link/settings" />);
    expect(screen.getByRole('link', { name: 'WhatsApp phone limits' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'WhatsApp phones' })).not.toHaveAttribute('aria-current');
  });

  it('marks a page by its parent path', () => {
    render(<Sidebar {...props} pathname="/orgs/123" />);
    expect(screen.getByRole('link', { name: 'Organisations' })).toHaveAttribute('aria-current', 'page');
  });

  it('hides the Super Admin groups from other roles', () => {
    render(<Sidebar {...props} isSuper={false} roleLabel="Growth" pathname="/" />);
    expect(screen.queryByText('Access')).not.toBeInTheDocument();
    expect(screen.queryByText('System')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Approvals' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});
