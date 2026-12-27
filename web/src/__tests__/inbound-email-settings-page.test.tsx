import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReplyStatus } from '../lib/api';

const { status, setUp, records, check } = vi.hoisted(() => ({
  status: vi.fn(),
  setUp: vi.fn(),
  records: vi.fn(),
  check: vi.fn(),
}));
vi.mock('../lib/api', () => ({ inboundEmail: { status, setUp, records, check } }));

import InboundEmailPage from '../app/(app)/settings/inbound-email/page';

const mx = {
  record: 'Receiving',
  name: 'replies.acme.test',
  type: 'MX',
  value: 'receive.example',
  ttl: 'Auto',
  status: 'pending',
  priority: 1,
};
const domain = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  domain: 'acme.test',
  mode: 'shared' as const,
  replyDomain: 'replies.shared.test',
  replySubdomain: null,
  receivingStatus: 'off',
  lastReplyAt: null,
  ...over,
});
const answer = (domains: ReturnType<typeof domain>[], shared: string | null = 'replies.shared.test'): ReplyStatus => ({
  sharedDomain: shared,
  sharedLastReplyAt: null,
  domains,
});

beforeEach(() => {
  vi.clearAllMocks();
  records.mockResolvedValue({ status: 'pending', records: [mx] });
});

describe('Settings → Email replies', () => {
  it('says where replies come to and offers the own address', async () => {
    status.mockResolvedValue(answer([domain()]));
    render(<InboundEmailPage />);
    expect(await screen.findByText('acme.test')).toBeTruthy();
    expect(screen.getAllByText(/replies\.shared\.test/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Use your own address' })).toBeTruthy();
  });

  it('says replies are off, in plain words, when no address is set up', async () => {
    status.mockResolvedValue(answer([domain({ mode: 'off', replyDomain: null })], null));
    render(<InboundEmailPage />);
    expect(await screen.findByText(/not switched on for this server/)).toBeTruthy();
    expect(screen.getByText('Nowhere: replies are off')).toBeTruthy();
  });

  it('sets up the own address and shows the records to add, then checks again', async () => {
    status.mockResolvedValue(answer([domain()]));
    setUp.mockResolvedValue({ status: 'pending', records: [mx] });
    check.mockResolvedValue({ status: 'pending', records: [mx] });
    render(<InboundEmailPage />);
    const start = await screen.findByRole('button', { name: 'Use your own address' });
    status.mockResolvedValue(answer([domain({ replySubdomain: 'replies.acme.test', receivingStatus: 'pending' })]));
    fireEvent.click(start);
    expect(await screen.findByText('receive.example')).toBeTruthy();
    expect(setUp).toHaveBeenCalledWith('d1');
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    expect(await screen.findByText(/Not found yet\. It can take/)).toBeTruthy();
    expect(check).toHaveBeenCalledWith('d1');
  });

  it('shows the plain error when someone may not change it', async () => {
    status.mockResolvedValue(answer([domain()]));
    setUp.mockRejectedValue(
      new Error('Only an Org Owner or Org Admin can set up or check replies on your own domain.'),
    );
    render(<InboundEmailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use your own address' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Only an Org Owner or Org Admin/));
  });

  it('shows the last reply for a domain on its own address', async () => {
    status.mockResolvedValue(
      answer([
        domain({
          mode: 'own',
          replyDomain: 'replies.acme.test',
          replySubdomain: 'replies.acme.test',
          receivingStatus: 'verified',
        }),
      ]),
    );
    render(<InboundEmailPage />);
    expect(await screen.findByText('On your own address')).toBeTruthy();
    expect(screen.getByText('No reply yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use your own address' })).toBeNull();
  });

  it('shows an error when the page cannot load', async () => {
    status.mockRejectedValue(new Error('Could not load'));
    render(<InboundEmailPage />);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load');
  });
});
