'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import {
  Banner,
  Btn,
  Card,
  EmptyState,
  FieldGrid,
  FormField,
  Note,
  PageHead,
  Pill,
  Select,
  Table,
  TextBox,
  type Tone,
} from '@/components/ui';

type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  lastLoginAt: string | null;
  createdAt: string;
  deactivatedAt: string | null;
  invitePending: boolean;
};

const ROLES: Record<string, { label: string; tone: Tone }> = {
  super_admin: { label: 'Super Admin', tone: 'warn' },
  support: { label: 'Support', tone: 'idle' },
  growth: { label: 'Growth', tone: 'good' },
};

function RoleOptions({ short }: { short?: boolean }) {
  return (
    <>
      <option value="support">{short ? 'Support' : 'Support — can view and act on orgs'}</option>
      <option value="growth">{short ? 'Growth' : 'Growth — growth views only'}</option>
      <option value="super_admin">{short ? 'Super Admin' : 'Super Admin — full access, can manage team'}</option>
    </>
  );
}

function InviteForm({ onInvited }: { onInvited: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('support');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !name.trim()) {
      setError('Name and email are required.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await adminFetch<{ adminUser: AdminUser }>('/admin/admin-users', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), name: name.trim(), role }),
      });
      setEmail('');
      setName('');
      setRole('support');
      setSuccess(`Invite sent to ${email.trim()}. They will receive an email to set up their account.`);
      await onInvited();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Invite team member"
      hint="An email is sent with a link to set up their account and choose their own password."
      footer={
        <Btn type="submit" form="invite-form" disabled={busy}>
          {busy ? 'Sending invite…' : 'Send invite'}
        </Btn>
      }
    >
      <form id="invite-form" className="ui-card-pad" onSubmit={(e) => void submit(e)}>
        <FieldGrid>
          <FormField label="Full name">
            <TextBox required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
          </FormField>
          <FormField label="Email">
            <TextBox
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
            />
          </FormField>
          <FormField label="Role" wide>
            <Select value={role} onChange={(e) => setRole(e.target.value)}>
              <RoleOptions />
            </Select>
          </FormField>
        </FieldGrid>
        <Note message={success ? { ok: true, text: success } : error ? { ok: false, text: error } : null} />
      </form>
    </Card>
  );
}

function StatusPill({ user }: { user: AdminUser }) {
  if (user.deactivatedAt) return <Pill tone="idle">Deactivated</Pill>;
  if (user.invitePending) return <Pill tone="warn">Invite sent</Pill>;
  return <Pill tone="good">Active</Pill>;
}

type RowProps = {
  user: AdminUser;
  superAdmin: boolean;
  pendingRole: string | undefined;
  busy: string | null;
  setPendingRole: (role: string) => void;
  onSaveRole: () => void;
  onResend: () => void;
  onDeactivate: () => void;
};

function RoleCell(p: RowProps) {
  const { user } = p;
  const dirty = p.pendingRole !== undefined && p.pendingRole !== user.role;
  if (!p.superAdmin || user.deactivatedAt) {
    const role = ROLES[user.role] ?? { label: user.role, tone: 'idle' as Tone };
    return <Pill tone={role.tone}>{role.label}</Pill>;
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Select
        aria-label={`Role for ${user.name}`}
        style={{ width: 150 }}
        value={p.pendingRole ?? user.role}
        onChange={(e) => p.setPendingRole(e.target.value)}
      >
        <RoleOptions short />
      </Select>
      {dirty && (
        <Btn small disabled={p.busy === `role:${user.id}`} onClick={p.onSaveRole}>
          {p.busy === `role:${user.id}` ? '…' : 'Save'}
        </Btn>
      )}
    </div>
  );
}

function RowActions(p: RowProps) {
  const { user } = p;
  if (!p.superAdmin || user.deactivatedAt) return null;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {user.invitePending && (
        <Btn small variant="secondary" disabled={p.busy === `resend:${user.id}`} onClick={p.onResend}>
          {p.busy === `resend:${user.id}` ? '…' : 'Resend invite'}
        </Btn>
      )}
      <Btn small variant="danger" disabled={p.busy === `off:${user.id}`} onClick={p.onDeactivate}>
        {p.busy === `off:${user.id}` ? '…' : 'Deactivate'}
      </Btn>
    </div>
  );
}

function TeamRow(p: RowProps) {
  const { user } = p;
  return (
    <tr className="ui-tr" style={{ opacity: user.deactivatedAt ? 0.6 : 1 }}>
      <td>
        <div style={{ fontWeight: 600 }}>{user.name}</div>
        <div className="ui-sub">{user.email}</div>
      </td>
      <td>
        <RoleCell {...p} />
      </td>
      <td className="ui-num">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : '—'}</td>
      <td className="ui-num">{new Date(user.createdAt).toLocaleDateString()}</td>
      <td>
        <StatusPill user={user} />
      </td>
      <td>
        <RowActions {...p} />
      </td>
    </tr>
  );
}

function useTeam() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setUsers((await adminFetch<{ users: AdminUser[] }>('/admin/admin-users')).users);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { users, setUsers, loading, error, load };
}

export default function AdminUsersPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const team = useTeam();
  const { users, setUsers, loading, error, load } = team;
  const [pendingRoles, setPendingRoles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    try {
      await job();
    } catch (e) {
      alert(String(e));
    } finally {
      setBusy(null);
    }
  };

  const saveRole = (user: AdminUser) => {
    const role = pendingRoles[user.id];
    if (!role || role === user.role) return;
    void run(`role:${user.id}`, async () => {
      await adminFetch<{ user: AdminUser }>(`/admin/admin-users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role } : u)));
      setPendingRoles(({ [user.id]: _done, ...rest }) => rest);
    });
  };

  const resend = (user: AdminUser) =>
    void run(`resend:${user.id}`, async () => {
      await adminFetch<{ ok: boolean }>(`/admin/admin-users/${user.id}/resend-invite`, { method: 'POST' });
      alert(`Invite resent to ${user.email}.`);
    });

  const deactivate = (user: AdminUser) => {
    if (!confirm(`Deactivate ${user.name} (${user.email})? They will lose admin access immediately.`)) return;
    void run(`off:${user.id}`, async () => {
      await adminFetch<{ user: AdminUser }>(`/admin/admin-users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deactivate: true }),
      });
      await load();
    });
  };

  if (!superAdmin && !loading) {
    return (
      <div className="ui-page" style={{ maxWidth: 560 }}>
        <PageHead title="Admin team" />
        <Banner tone="warn">
          <strong>Super Admin access required.</strong> Only Super Admins can view and manage the admin team.
        </Banner>
      </div>
    );
  }

  return (
    <div className="ui-page">
      <PageHead title="Admin team">Manage admin panel accounts. Each person gets their own named login.</PageHead>
      <InviteForm onInvited={load} />
      {error && <Note message={{ ok: false, text: error }} />}
      <Card title="Team">
        {loading && <EmptyState title="Loading team…" />}
        {!loading && !error && users.length === 0 && (
          <EmptyState title="No admin users yet">Invite someone above and they appear here.</EmptyState>
        )}
        {!loading && users.length > 0 && (
          <Table headers={['Name / Email', 'Role', 'Last login', 'Joined', 'Status', 'Actions']}>
            {users.map((user) => (
              <TeamRow
                key={user.id}
                user={user}
                superAdmin={superAdmin}
                pendingRole={pendingRoles[user.id]}
                busy={busy}
                setPendingRole={(role) => setPendingRoles((prev) => ({ ...prev, [user.id]: role }))}
                onSaveRole={() => saveRole(user)}
                onResend={() => resend(user)}
                onDeactivate={() => deactivate(user)}
              />
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
