'use client';

import { useState, type FormEvent } from 'react';
import { PERMISSIONS } from '@collegeos/permissions';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { DateInput } from '@/components/common/DateInput';
import { DateText } from '@/components/common/DateText';
import { Field } from '@/components/common/Field';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SelectField } from '@/components/common/SelectField';
import { StatusBadge } from '@/components/common/StatusBadge';
import { api, errorMessage } from '@/lib/api';
import { useList } from '@/lib/hooks';
import { useTenant } from '@/lib/tenant-context';

interface Session {
  id: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: string;
}

interface FormState {
  id?: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
}

const EMPTY: FormState = { name: '', code: '', startDate: '', endDate: '' };

export default function SessionsPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const list = useList<Session>('/academic-sessions', { page, limit: 20, status });

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    if (!form.startDate || !form.endDate) {
      setFormError('Choose both the start date and the end date.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const body = { name: form.name, code: form.code, startDate: form.startDate, endDate: form.endDate };
      if (form.id) await api(`/academic-sessions/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/academic-sessions', { method: 'POST', body: JSON.stringify(body) });
      setNotice(form.id ? 'Session updated.' : 'Session created.');
      setForm(null);
      list.reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setNotice(success);
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<Session>[] = [
    {
      key: 'name',
      header: 'Session',
      cell: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.name}</p>
          <p className="font-mono text-xs text-slate-500">{s.code}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Dates',
      cell: (s) => (
        <span>
          <DateText value={s.startDate} /> to <DateText value={s.endDate} />
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (s) => (s.isCurrent ? <StatusBadge status="current" label="Current" /> : <StatusBadge status={s.status} />),
    },
    {
      key: 'actions',
      header: '',
      cell: (s) =>
        manage && s.status === 'active' ? (
          <div className="flex flex-wrap justify-end gap-2">
            {!s.isCurrent ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => run(() => api(`/academic-sessions/${s.id}/set-current`, { method: 'POST' }), `${s.name} is now the current session.`)}
              >
                Set current
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setForm({ id: s.id, name: s.name, code: s.code, startDate: s.startDate, endDate: s.endDate });
              }}
            >
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setArchiving(s)}>
              Archive
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Academic sessions"
        description="Sessions are the years or batches your college runs, for example 2026. One session is current."
        action={
          manage ? (
            <Button
              onClick={() => {
                setFormError(null);
                setForm(EMPTY);
              }}
            >
              Add session
            </Button>
          ) : undefined
        }
      />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <div className="mb-4 max-w-xs">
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
        rowKey={(s) => s.id}
        loading={list.loading}
        error={list.error}
        meta={list.meta}
        onPage={setPage}
        emptyTitle="No academic sessions found"
        emptyHint={manage ? 'Add your first session, then set it as current.' : undefined}
      />

      <Modal open={form !== null} title={form?.id ? 'Edit session' : 'Add session'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <Field
              label="Name"
              name="name"
              required
              placeholder="2026 Batch"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Field
              label="Code"
              name="code"
              required
              placeholder="2026"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DateInput
                label="Start date"
                name="startDate"
                required
                value={form.startDate}
                onChange={(iso) => setForm({ ...form, startDate: iso })}
              />
              <DateInput
                label="End date"
                name="endDate"
                required
                value={form.endDate}
                onChange={(iso) => setForm({ ...form, endDate: iso })}
              />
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

      <ConfirmDialog
        open={archiving !== null}
        title="Archive session"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={async () => {
          if (!archiving) return;
          const target = archiving;
          setArchiving(null);
          await run(() => api(`/academic-sessions/${target.id}`, { method: 'DELETE' }), 'Session archived.');
        }}
        onCancel={() => setArchiving(null)}
      >
        {archiving?.name} cannot be used for new sections after it is archived.
        {archiving?.isCurrent ? ' It is the current session, so no session will be current afterwards.' : ''}
      </ConfirmDialog>
    </>
  );
}