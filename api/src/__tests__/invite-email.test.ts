/**
 * Tests for sendInviteEmail — verifies it calls sendEmail with branded HTML.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSendEmail = vi.fn();

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));

describe('sendInviteEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-id-1');
  });

  it('calls sendEmail with correct recipient and subject', async () => {
    const { sendInviteEmail } = await import('../services/invite-email.js');
    await sendInviteEmail({
      to: 'alice@partner.com',
      orgName: 'Acme Corp',
      inviterName: 'Bob',
      spaces: [{ name: 'Default', role: 'space_operator' }],
      token: 'tok123',
      baseUrl: 'http://localhost:3000',
    });

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.to).toBe('alice@partner.com');
    expect(call.subject).toContain('Acme Corp');
  });

  it('sends branded HTML (contains ChannelOps header and CTA colour)', async () => {
    const { sendInviteEmail } = await import('../services/invite-email.js');
    await sendInviteEmail({
      to: 'alice@partner.com',
      orgName: 'Acme Corp',
      inviterName: 'Bob',
      spaces: [],
      token: 'tok456',
      baseUrl: 'http://localhost:3000',
    });

    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('#C84000');
    expect(call.html).toContain('http://localhost:3000/invite/tok456');
  });

  it('includes the inviter name in the HTML body', async () => {
    const { sendInviteEmail } = await import('../services/invite-email.js');
    await sendInviteEmail({
      to: 'x@y.com',
      orgName: 'Org',
      inviterName: 'Charlie',
      spaces: [],
      token: 't',
      baseUrl: 'http://localhost:3000',
    });

    expect(mockSendEmail.mock.calls[0]![0].html).toContain('Charlie');
  });

  it('includes plain-text fallback', async () => {
    const { sendInviteEmail } = await import('../services/invite-email.js');
    await sendInviteEmail({
      to: 'x@y.com',
      orgName: 'Org',
      inviterName: 'Bob',
      spaces: [],
      token: 'tok789',
      baseUrl: 'http://localhost:3000',
    });

    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.text).toContain('http://localhost:3000/invite/tok789');
  });

  it('renders space name and role in the HTML', async () => {
    const { sendInviteEmail } = await import('../services/invite-email.js');
    await sendInviteEmail({
      to: 'x@y.com',
      orgName: 'Org',
      inviterName: 'Bob',
      spaces: [{ name: 'Engineering', role: 'space_admin' }],
      token: 't',
      baseUrl: 'http://localhost:3000',
    });

    const html = mockSendEmail.mock.calls[0]![0].html as string;
    expect(html).toContain('Engineering');
    expect(html).toContain('Admin');
  });
});
