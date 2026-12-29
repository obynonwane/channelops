import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DomainChecks } from '../components/DomainChecks';
import { EmailConsent, EMAIL_CONSENT_TEXT } from '../components/EmailConsent';

describe('the checks of a sending domain', () => {
  it('shows each check in plain words, and the record to add for a warning', () => {
    render(
      <DomainChecks
        checks={[
          { key: 'signing', state: 'ready', title: 'Signing', detail: 'Your mail is signed.' },
          {
            key: 'dmarc',
            state: 'warning',
            title: 'DMARC record',
            detail: 'No DMARC record found.',
            record: { type: 'TXT', name: '_dmarc.acme.example', value: 'v=DMARC1; p=none' },
          },
          { key: 'spf', state: 'unknown', title: 'SPF record', detail: 'We could not look this up just now.' },
        ]}
      />,
    );
    expect(screen.getByText('Is this domain ready?')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(screen.getByText('Worth fixing')).toBeTruthy();
    expect(screen.getByText('Could not check')).toBeTruthy();
    expect(screen.getByText(/TXT _dmarc.acme.example v=DMARC1; p=none/)).toBeTruthy();
  });
});

describe('the consent box for email contacts', () => {
  it('shows what the person vouches for and reports a tick', () => {
    const onChange = vi.fn();
    render(<EmailConsent checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(new RegExp(EMAIL_CONSENT_TEXT.slice(0, 30))));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
