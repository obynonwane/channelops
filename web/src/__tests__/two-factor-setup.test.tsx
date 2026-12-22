import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const enable = vi.fn();
const verify = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAA') } }));
vi.mock('../lib/api', () => ({
  auth: { session: vi.fn().mockResolvedValue({ user: { id: 'u-1', name: 'Ada', email: 'ada@x.com' } }) },
  twoFactor: { enable: (...a: unknown[]) => enable(...a), verify: (...a: unknown[]) => verify(...a) },
}));

import TwoFactorSetupPage from '../app/two-factor-setup/page';

beforeEach(() => {
  vi.clearAllMocks();
  enable.mockResolvedValue({
    totpURI: 'otpauth://totp/ChannelOps:ada@x.com?secret=JBSWY3DPEHPK3PXP&issuer=ChannelOps',
    backupCodes: ['aaaa-1111', 'bbbb-2222'],
  });
  verify.mockResolvedValue({ status: true });
});

describe('two-factor setup page', () => {
  it('asks for the password, shows the setup key, checks the first code, then shows the backup codes once', async () => {
    render(<TwoFactorSetupPage />);
    fireEvent.change(await screen.findByLabelText(/Your password/), { target: { value: 'Pass-1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
    expect(enable).toHaveBeenCalledWith('Pass-1234');
    expect(screen.queryByText('aaaa-1111')).toBeNull();

    fireEvent.change(screen.getByLabelText(/6-digit code/), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Turn on/ }));
    expect(await screen.findByText('aaaa-1111')).toBeTruthy();
    expect(verify).toHaveBeenCalledWith('123456');
    expect(screen.getByText(/You will not see them again/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /I have saved these codes/ }));
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('shows a wrong code as a plain sentence and keeps the codes hidden', async () => {
    verify.mockRejectedValue(new Error('That code is not right. Try the next one.'));
    render(<TwoFactorSetupPage />);
    fireEvent.change(await screen.findByLabelText(/Your password/), { target: { value: 'Pass-1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    await screen.findByText('JBSWY3DPEHPK3PXP');
    fireEvent.change(screen.getByLabelText(/6-digit code/), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Turn on/ }));
    await waitFor(() => expect(screen.getByText('That code is not right. Try the next one.')).toBeTruthy());
    expect(screen.queryByText('aaaa-1111')).toBeNull();
  });
});
