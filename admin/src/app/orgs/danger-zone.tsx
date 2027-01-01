'use client';

import { useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Banner, Btn, FormField, ReasonField, Section, TextBox } from '@/components/ui';
import type { OrgCtx, OrgDetail } from './types';

function EmergencyStop({ ctx }: { ctx: OrgCtx }) {
  const { org } = ctx;
  const toggle = async () => {
    const next = !org.emergencyStopActive;
    const msg = next
      ? `Activate emergency stop for ${org.name}? All live sends will be blocked immediately.`
      : `Lift emergency stop for ${org.name}? Sends will resume normally.`;
    if (!confirm(msg)) return;
    try {
      await adminFetch<unknown>(`/admin/orgs/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ emergencyStopActive: next }),
      });
      ctx.patch({ emergencyStopActive: next });
      ctx.notify(next ? 'Emergency stop activated' : 'Emergency stop lifted');
    } catch (e) {
      ctx.notify(String(e));
    }
  };
  return (
    <Section
      title="Emergency stop"
      hint={org.emergencyStopActive ? 'All live sends are currently blocked.' : 'Immediately block all outgoing sends.'}
    >
      <Btn variant={org.emergencyStopActive ? 'secondary' : 'danger-solid'} onClick={() => void toggle()}>
        {org.emergencyStopActive ? 'Lift emergency stop' : 'Activate emergency stop'}
      </Btn>
    </Section>
  );
}

function Suspension({ ctx }: { ctx: OrgCtx }) {
  const { org } = ctx;
  const [reason, setReason] = useState('');
  const suspend = async () => {
    if (!reason.trim()) {
      alert('A reason is required to suspend an organisation.');
      return;
    }
    if (!confirm(`Suspend ${org.name}? This will immediately block all outgoing sends.`)) return;
    try {
      const d = await adminFetch<{ org: OrgDetail }>(`/admin/orgs/${org.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      ctx.patch(d.org, { suspendedAt: d.org.suspendedAt, emergencyStopActive: true });
      setReason('');
      ctx.notify('Organisation suspended');
    } catch (e) {
      ctx.notify(String(e));
    }
  };
  const lift = async () => {
    if (!confirm(`Remove suspension for ${org.name}?`)) return;
    try {
      const d = await adminFetch<{ org: OrgDetail }>(`/admin/orgs/${org.id}/suspend`, { method: 'DELETE' });
      ctx.patch(d.org, { suspendedAt: null, emergencyStopActive: false });
      ctx.notify('Suspension removed');
    } catch (e) {
      ctx.notify(String(e));
    }
  };
  return (
    <Section title="Suspension" hint="Blocks every outgoing send until you remove it.">
      {org.suspendedAt ? (
        <Btn variant="secondary" onClick={() => void lift()}>
          Remove suspension
        </Btn>
      ) : (
        <div className="ui-stack">
          <ReasonField label="Reason for suspension (required)" value={reason} onChange={setReason} />
          <div>
            <Btn variant="danger-solid" disabled={!reason.trim()} onClick={() => void suspend()}>
              Suspend organisation
            </Btn>
          </div>
        </div>
      )}
    </Section>
  );
}

function DeleteForm({ org, close }: { org: OrgDetail; close: () => void }) {
  const [confirmName, setConfirmName] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const ready = !busy && confirmName === org.name && !!reason.trim();

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await adminFetch<{ approvalId: string }>(`/admin/orgs/${org.id}/delete`, {
        method: 'POST',
        body: JSON.stringify({ confirmName, reason }),
      });
      setResult(`Deletion queued — approval ID: ${d.approvalId}. Requires approval from another Super Admin.`);
      setConfirmName('');
      setReason('');
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (result) return <Banner tone="warn">{result}</Banner>;
  return (
    <div className="ui-danger ui-stack">
      <strong style={{ color: '#B42318', fontSize: 13 }}>
        This queues the deletion for approval. A second Super Admin must approve before anything is deleted.
      </strong>
      <FormField label={`Type ${org.name} to confirm`}>
        <TextBox value={confirmName} placeholder={org.name} onChange={(e) => setConfirmName(e.target.value)} />
      </FormField>
      <ReasonField label="Reason" value={reason} onChange={setReason} />
      {error && <Banner tone="bad">{error}</Banner>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn variant="danger-solid" disabled={!ready} onClick={() => void run()}>
          {busy ? 'Queueing…' : 'Queue deletion'}
        </Btn>
        <Btn variant="secondary" onClick={close}>
          Cancel
        </Btn>
      </div>
    </div>
  );
}

function DeleteOrg({ org }: { org: OrgDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <Section title="Delete organisation" hint="Needs a second Super Admin to approve.">
      {open ? (
        <DeleteForm org={org} close={() => setOpen(false)} />
      ) : (
        <Btn variant="danger" onClick={() => setOpen(true)}>
          Delete organisation…
        </Btn>
      )}
    </Section>
  );
}

export function DangerZone({ ctx }: { ctx: OrgCtx }) {
  return (
    <>
      <EmergencyStop ctx={ctx} />
      <Suspension ctx={ctx} />
      <DeleteOrg org={ctx.org} />
    </>
  );
}
