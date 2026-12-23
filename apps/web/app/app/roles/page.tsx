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
import { StatusBadge } from '@/components/common/StatusBadge';
import { api, errorMessage } from '@/lib/api';
import { useList } from '@/lib/hooks';
import { useTenant } from '@/lib/tenant-context';

interface Role {
  id: string;
  key?: string;
  name: string;
  description?: string;
  isSystem: boolean;
  permissions: string[];
}
interface PermissionGroup {
  group: string;
  permissions: { permission: string; grantable: boolean }[];
}
interface FormState {
  id?: string;
  name: string;
  description: string;
  permissions: string[];
}

const label = (group: string) => group.charAt(0).toUpperCase() + group.slice(1);

export default function RolesPage() {
  const { me, can } = useTenant();
  const manage = can(PERMISSIONS.ROLES_MANAGE);
  const mine = new Set(me.permissions);

  const roles = useList<Role>('/tenant/roles');
  const groups = useList<PermissionGroup>('/tenant/permissions');

  const [form, setForm] = useState<FormState | null>(null);
  const [viewing, setViewing] = useState<Role | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggle(permission: string) {
    if (!form) return;
    const has = form.permissions.includes(permission);
    setForm({
      ...form,
      permissions: has ? form.permissions.filter((p) => p !== permission) : [...form.permissions, permission],
    });
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    if (form.permissions.length === 0) {
      setFormError('Choose at least one permission.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const body = { name: form.name, description: form.description || undefined, permissions: form.permissions };
      if (form.id) await api(`/tenant/roles/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/tenant/roles', { method: 'POST', body: JSON.stringify(body) });
      setNotice(form.id ? 'Role updated.' : 'Role created.');
      setForm(null);
      roles.reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/tenant/roles/${deleting.id}`, { method: 'DELETE' });
      setNotice('Role deleted.');
      roles.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(null);
      setBusy(false);
    }
  }

  const columns: Column<Role>[] = [
    {
      key: 'name',
      header: 'Role',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.name}</p>
          {r.description ? <p className="text-xs text-slate-500">{r.description}</p> : null}
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      cell: (r) => <StatusBadge status={r.isSystem ? 'pending' : 'active'} label={r.isSystem ? 'System' : 'Custom'} />,
    },
    { key: 'count', header: 'Permissions', cell: (r) => <span className="tabular-nums">{r.permissions.length}</span> },
    {
      key: 'actions',
      header: '',
      cell: (r) => {
        const withinOwn = r.permissions.every((p) => mine.has(p));
        return (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setViewing(r)}>
              View
            </Button>
            {manage && !r.isSystem && withinOwn ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setFormError(null);
                    setForm({ id: r.id, name: r.name, description: r.description ?? '', permissions: [...r.permissions] });
                  }}
                >
                  Edit
                </Button>
                <Button variant="secondary" onClick={() => setDeleting(r)}>
                  Delete
                </Button>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Roles"
        description="A role is a set of permissions. You can only give permissions you have yourself."
        action={
          manage ? (
            <Button
              onClick={() => {
                setFormError(null);
                setForm({ name: '', description: '', permissions: [] });
              }}
            >
              Add role
            </Button>
          ) : undefined
        }
      />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <DataTable
        columns={columns}
        rows={roles.items}
        rowKey={(r) => r.id}
        loading={roles.loading}
        error={roles.error}
        emptyTitle="No roles"
      />

      <Modal open={form !== null} title={form?.id ? 'Edit role' : 'Add role'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <Field label="Name" name="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="Description (optional)" name="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <div className="max-h-72 space-y-4 overflow-y-auto rounded-lg border border-slate-200 p-3">
              {groups.items.map((g) => (
                <fieldset key={g.group}>
                  <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{label(g.group)}</legend>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {g.permissions.map((p) => (
                      <label
                        key={p.permission}
                        className={`flex items-center gap-2 text-sm ${p.grantable ? 'text-slate-700' : 'text-slate-400'}`}
                        title={p.grantable ? undefined : 'You do not have this permission'}
                      >
                        <input
                          type="checkbox"
                          disabled={!p.grantable}
                          checked={form.permissions.includes(p.permission)}
                          onChange={() => toggle(p.permission)}
                        />
                        {p.permission}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setForm(null)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={viewing !== null} title={viewing ? `${viewing.name} permissions` : ''} onClose={() => setViewing(null)}>
        {viewing ? (
          <div className="space-y-4">
            <ul className="grid max-h-80 gap-1 overflow-y-auto text-sm text-slate-700 sm:grid-cols-2">
              {viewing.permissions.map((p) => (
                <li key={p} className="font-mono text-xs">
                  {p}
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setViewing(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete role"
        confirmLabel="Delete"
        danger
        loading={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      >
        {deleting?.name} will be deleted. A role that is still assigned to members cannot be deleted.
      </ConfirmDialog>
    </>
  );
}