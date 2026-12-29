import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EmailReplyPanel } from '../components/EmailReplyPanel';
import type { EmailReply } from '../lib/api';

const reply = (over: Partial<EmailReply> = {}): EmailReply => ({
  subject: 'Re: Q1 schedule',
  earlierMessages: 'On Monday Ada wrote:\n> please confirm',
  automatic: false,
  fromOtherAddress: false,
  senderUnverified: false,
  attachments: [],
  ...over,
});

describe('the email details of a reply', () => {
  it('says when we could not confirm who sent it, and says nothing otherwise', () => {
    const { rerender } = render(<EmailReplyPanel conversationId="c1" reply={reply({ senderUnverified: true })} />);
    expect(screen.getByText('We could not confirm who sent this')).toBeTruthy();
    rerender(<EmailReplyPanel conversationId="c1" reply={reply()} />);
    expect(screen.queryByText('We could not confirm who sent this')).toBeNull();
  });

  it('keeps the earlier messages folded until asked, and folds them again', () => {
    render(<EmailReplyPanel conversationId="c1" reply={reply()} />);
    expect(screen.queryByText(/please confirm/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Earlier messages/ }));
    expect(screen.getByText(/please confirm/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hide earlier messages/ }));
    expect(screen.queryByText(/please confirm/)).toBeNull();
  });

  it('shows no fold when there is nothing earlier', () => {
    render(<EmailReplyPanel conversationId="c1" reply={reply({ earlierMessages: '  ' })} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says when a reply is automatic or came from another address', () => {
    render(<EmailReplyPanel conversationId="c1" reply={reply({ automatic: true, fromOtherAddress: true })} />);
    expect(screen.getByText('Automatic reply')).toBeTruthy();
    expect(screen.getByText(/different address/)).toBeTruthy();
  });

  it('links a ready file, and explains the ones that were removed or not kept', () => {
    render(
      <EmailReplyPanel
        conversationId="c1"
        reply={reply({
          attachments: [
            { id: 'f1', filename: 'proof.pdf', size: 184320, contentType: 'application/pdf', state: 'ready' },
            { id: 'f2', filename: 'bad.pdf', size: 20480, contentType: 'application/pdf', state: 'virus' },
            { id: 'f3', filename: 'big.mov', size: 12_000_000, contentType: 'video/quicktime', state: 'not_kept' },
          ],
        })}
      />,
    );
    const link = screen.getByRole('link', { name: 'proof.pdf' });
    expect(link.getAttribute('href')).toMatch(/\/api\/conversations\/c1\/attachments\/f1$/);
    expect(screen.getByText('180 KB')).toBeTruthy();
    expect(screen.getByText('11.4 MB')).toBeTruthy();
    expect(screen.getByText('Removed: virus found')).toBeTruthy();
    expect(screen.getByText(/Not kept/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'bad.pdf' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'big.mov' })).toBeNull();
  });

  it('never renders the email text as HTML', () => {
    render(<EmailReplyPanel conversationId="c1" reply={reply({ earlierMessages: '<img src=x onerror=alert(1)>' })} />);
    fireEvent.click(screen.getByRole('button', { name: /Earlier messages/ }));
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
  });
});
