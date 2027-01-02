'use client';

import { useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Banner, Btn, ReasonField, Section } from '@/components/ui';
import type { OrgDetail } from './types';

type Link = { token: string; url: string; expiresAt: string };

export function SupportAccess({ org }: { org: OrgDetail }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<Link | null>(null);

  const start = async () => {
    if (!reason.trim()) {
      alert('A reason is required for impersonation.');
      return;
    }
    setBusy(true);
    try {
      setLink(
        await adminFetch<Link>(`/admin/orgs/${org.id}/impersonate`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      );
    } catch (e) {
      alert(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Impersonation" hint="Open the customer's workspace as they see it. The reason is recorded.">
      {link ? (
        <Banner tone="good">
          <strong>Impersonation link ready.</strong> Expires {new Date(link.expiresAt).toLocaleString()}.
          <div style={{ marginTop: 8, display: 'flex', gap: 12, alignItems: 'center' }}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontWeight: 650, color: 'var(--ui-accent)' }}
            >
              Open in new tab →
            </a>
            <Btn small variant="secondary" onClick={() => setLink(null)}>
              Dismiss
            </Btn>
          </div>
        </Banner>
      ) : open ? (
        <div className="ui-stack">
          <ReasonField label="Reason for impersonation" value={reason} onChange={setReason} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn disabled={busy || !reason.trim()} onClick={() => void start()}>
              {busy ? 'Getting link…' : 'Get link'}
            </Btn>
            <Btn
              variant="secondary"
              onClick={() => {
                setOpen(false);
                setReason('');
              }}
            >
              Cancel
            </Btn>
          </div>
        </div>
      ) : (
        <Btn variant="secondary" onClick={() => setOpen(true)}>
          Impersonate org
        </Btn>
      )}
    </Section>
  );
}
