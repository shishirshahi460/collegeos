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
import { StatusBadge } from '@/components/common/StatusBadge';
import { api, errorMessage } from '@/lib/api';
import { useDebounced, useList } from '@/lib/hooks';
import { useTenant } from '@/lib/tenant-context';

interface Department {
  id: string;
  name: string;
  code: string;
  description?: string;
  status: string;
}

interface FormState {
  id?: string;
  name: string;
  code: string;
  description: string;
}

const EMPTY: FormState = { name: '', code: '', description: '' };

export default function DepartmentsPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);
  const list = useList<Department>('/departments', { page, limit: 20, search: debounced, status });

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Department | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setFormError(null);
    try {
      const body = {
        name: form.name,
        code: form.code,
        description: form.id ? form.description : form.description || undefined,
      };
      if (form.id) await api(`/departments/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/departments', { method: 'POST', body: JSON.stringify(body) });
      setNotice(form.id ? 'Department updated.' : 'Department created.');
      setForm(null);
      list.reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!archiving) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/departments/${archiving.id}`, { method: 'DELETE' });
      setNotice('Department archived.');
      setArchiving(null);
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
      setArchiving(null);
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<Department>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (d) => (
        <div>
          <p className="font-medium text-slate-900">{d.name}</p>
          {d.description ? <p className="text-xs text-slate-500">{d.description}</p> : null}
        </div>
      ),
    },
    { key: 'code', header: 'Code', cell: (d) => <span className="font-mono text-xs">{d.code}</span> },
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.status} /> },
    {
      key: 'actions',
      header: '',
      cell: (d) =>
        manage && d.status === 'active' ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setForm({ id: d.id, name: d.name, code: d.code, description: d.description ?? '' });
              }}
            >
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setArchiving(d)}>
              Archive
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Departments"
        description="Departments group your programs, for example Computing or Management."
        action={
          manage ? (
            <Button
              onClick={() => {
                setFormError(null);
                setForm(EMPTY);
              }}
            >
              Add department
            </Button>
          ) : undefined
        }
      />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px]">
        <Field
          label="Search"
          name="search"
          placeholder="Name or code"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <SelectField
          label="Status"
          name="status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
            { value: '', label: 'All' },
          ]}
        />
      </div>

      <DataTable
        columns={columns}
        rows={list.items}
        rowKey={(d) => d.id}
        loading={list.loading}
        error={list.error}
        meta={list.meta}
        onPage={setPage}
        emptyTitle="No departments found"
        emptyHint={manage ? 'Add your first department to get started.' : undefined}
      />

      <Modal open={form !== null} title={form?.id ? 'Edit department' : 'Add department'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <Field
              label="Name"
              name="name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Field
              label="Code"
              name="code"
              required
              placeholder="CMP"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <Field
              label="Description (optional)"
              name="description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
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

      <ConfirmDialog
        open={archiving !== null}
        title="Archive department"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      >
        {archiving?.name} will no longer be available for new programs. Existing records are kept.
      </ConfirmDialog>
    </>
  );
}