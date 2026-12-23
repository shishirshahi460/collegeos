'use client';

import { useState, type FormEvent } from 'react';
import { PERMISSIONS } from '@collegeos/permissions';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Field } from '@/components/common/Field';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SelectField } from '@/components/common/SelectField';
import { api, errorMessage } from '@/lib/api';
import { useList } from '@/lib/hooks';
import { useTenant } from '@/lib/tenant-context';

interface Member {
  id: string;
  fullName?: string;
  email?: string;
  status: string;
  roles: { id: string; name: string }[];
}

interface PendingInvite {
  id: string;
  email: string;
  role: { name?: string };
  expiresAt: string;
}

interface RoleRow {
  id: string;
  key?: string;
  name: string;
  status: string;
  permissions: string[];
}

export default function MembersPage() {
  const { me, can } = useTenant();
  const canInvite = can(PERMISSIONS.MEMBERS_INVITE);
  const canUpdate = can(PERMISSIONS.MEMBERS_UPDATE);
  const canRemove = can(PERMISSIONS.MEMBERS_REMOVE);

  const [page, setPage] = useState(1);
  const members = useList<Member>('/tenant/members', { page, limit: 20 });
  const invites = useList<PendingInvite>('/tenant/invitations', { limit: 50 });
  const roles = useList<RoleRow>('/tenant/roles', {}, can(PERMISSIONS.ROLES_VIEW));

  // Aafnu bhanda badhi permission bhako role dekhaudaina (server le pani rokchha).
  const mine = new Set(me.permissions);
  const assignable = roles.items.filter((r) => r.status === 'active' && r.permissions.every((p) => mine.has(p)));
  const roleOptions = assignable.map((r) => ({ value: r.id, label: r.name }));

  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [change, setChange] = useState<{ member: Member; roleId: string } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setNotice(success);
      members.reload();
      invites.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const role = assignable.find((r) => r.id === (inviteRole || assignable[0]?.id));
    if (!role?.key) {
      setError('Choose a system role to invite with.');
      return;
    }
    await run(
      () => api('/tenant/invitations', { method: 'POST', body: JSON.stringify({ email, roleKey: role.key }) }),
      'Invitation created. In development, the link is printed in the API terminal.',
    );
    setEmail('');
  }

  async function saveRole() {
    if (!change) return;
    setBusy(true);
    setModalError(null);
    try {
      await api(`/tenant/members/${change.member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleIds: [change.roleId] }),
      });
      setNotice('Role updated.');
      setChange(null);
      members.reload();
    } catch (err) {
      setModalError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const memberColumns: Column<Member>[] = [
    {
      key: 'person',
      header: 'Member',
      cell: (m) => (
        <div>
          <p className="font-medium text-slate-900">{m.fullName ?? '-'}</p>
          <p className="text-xs text-slate-500">{m.email}</p>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Role',
      cell: (m) => (
        <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
          {m.roles.map((r) => r.name).join(', ') || 'No role'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      cell: (m) =>
        canUpdate || canRemove ? (
          <div className="flex justify-end gap-2">
            {canUpdate && roleOptions.length > 0 ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setModalError(null);
                  setChange({ member: m, roleId: m.roles[0]?.id ?? roleOptions[0].value });
                }}
              >
                Change role
              </Button>
            ) : null}
            {canRemove ? (
              <Button variant="secondary" onClick={() => setRemoving(m)}>
                Remove
              </Button>
            ) : null}
          </div>
        ) : null,
    },
  ];

  const inviteColumns: Column<PendingInvite>[] = [
    { key: 'email', header: 'Email', cell: (i) => i.email },
    { key: 'role', header: 'Role', cell: (i) => i.role.name ?? '-' },
    { key: 'expires', header: 'Expires', cell: (i) => new Date(i.expiresAt).toLocaleDateString() },
    {
      key: 'actions',
      header: '',
      cell: (i) =>
        canInvite ? (
          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => run(() => api(`/tenant/invitations/${i.id}`, { method: 'DELETE' }), 'Invitation revoked.')}
            >
              Revoke
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title="Members" description="People who can sign in to this college, and what they can do." />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      {canInvite && roleOptions.length > 0 ? (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Invite someone</h2>
          <form onSubmit={onInvite} className="mt-4 grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
            <Field
              label="Email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <SelectField
              label="Role"
              name="role"
              value={inviteRole || roleOptions[0].value}
              onChange={(e) => setInviteRole(e.target.value)}
              options={roleOptions}
            />
            <Button type="submit" loading={busy}>
              Send invite
            </Button>
          </form>
        </section>
      ) : null}

      <h2 className="mb-3 text-lg font-semibold text-slate-900">Current members</h2>
      <DataTable
        columns={memberColumns}
        rows={members.items}
        rowKey={(m) => m.id}
        loading={members.loading}
        error={members.error}
        meta={members.meta}
        onPage={setPage}
        emptyTitle="No members yet"
      />

      <h2 className="mb-3 mt-8 text-lg font-semibold text-slate-900">Pending invitations</h2>
      <DataTable
        columns={inviteColumns}
        rows={invites.items}
        rowKey={(i) => i.id}
        loading={invites.loading}
        error={invites.error}
        emptyTitle="No pending invitations"
      />

      <Modal open={change !== null} title="Change role" onClose={() => setChange(null)}>
        {change ? (
          <div className="space-y-4">
            {modalError ? <Alert>{modalError}</Alert> : null}
            <p className="text-sm text-slate-600">
              {change.member.fullName ?? change.member.email} will get only the role you choose.
            </p>
            <SelectField
              label="Role"
              name="changeRole"
              value={change.roleId}
              onChange={(e) => setChange({ ...change, roleId: e.target.value })}
              options={roleOptions}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setChange(null)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={saveRole} loading={busy}>
                Save
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={removing !== null}
        title="Remove member"
        confirmLabel="Remove"
        danger
        loading={busy}
        onConfirm={async () => {
          if (!removing) return;
          const target = removing;
          setRemoving(null);
          await run(() => api(`/tenant/members/${target.id}`, { method: 'DELETE' }), 'Member removed.');
        }}
        onCancel={() => setRemoving(null)}
      >
        {removing?.fullName ?? removing?.email} will lose access to this college immediately. Their account is kept.
      </ConfirmDialog>
    </>
  );
}