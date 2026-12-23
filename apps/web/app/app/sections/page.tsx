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
import { useList } from '@/lib/hooks';
import { useTenant } from '@/lib/tenant-context';

interface Section {
  id: string;
  programId: string;
  academicSessionId: string;
  name: string;
  capacity?: number;
  status: string;
}
interface Program {
  id: string;
  name: string;
  status: string;
}
interface Session {
  id: string;
  name: string;
  status: string;
  isCurrent: boolean;
}
interface FormState {
  id?: string;
  programId: string;
  academicSessionId: string;
  name: string;
  capacity: string;
}

export default function SectionsPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [programId, setProgramId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);

  const programs = useList<Program>('/programs', { limit: 100 });
  const sessions = useList<Session>('/academic-sessions', { limit: 100 });
  const list = useList<Section>('/sections', { page, limit: 20, programId, academicSessionId: sessionId, status });

  const programName = new Map(programs.items.map((p) => [p.id, p.name]));
  const sessionName = new Map(sessions.items.map((s) => [s.id, s.name]));
  const activePrograms = programs.items.filter((p) => p.status === 'active');
  const activeSessions = sessions.items.filter((s) => s.status === 'active');

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Section | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setFormError(null);
    try {
      const capacity = form.capacity.trim() === '' ? undefined : Number(form.capacity);
      if (form.id) {
        await api(`/sections/${form.id}`, { method: 'PATCH', body: JSON.stringify({ name: form.name, capacity }) });
      } else {
        await api('/sections', {
          method: 'POST',
          body: JSON.stringify({
            programId: form.programId,
            academicSessionId: form.academicSessionId,
            name: form.name,
            capacity,
          }),
        });
      }
      setNotice(form.id ? 'Section updated.' : 'Section created.');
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
      await api(`/sections/${archiving.id}`, { method: 'DELETE' });
      setNotice('Section archived.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setArchiving(null);
      setBusy(false);
    }
  }

  const columns: Column<Section>[] = [
    { key: 'name', header: 'Section', cell: (s) => <span className="font-medium text-slate-900">{s.name}</span> },
    { key: 'program', header: 'Program', cell: (s) => programName.get(s.programId) ?? '-' },
    { key: 'session', header: 'Session', cell: (s) => sessionName.get(s.academicSessionId) ?? '-' },
    { key: 'capacity', header: 'Capacity', cell: (s) => <span className="tabular-nums">{s.capacity ?? '-'}</span> },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
    {
      key: 'actions',
      header: '',
      cell: (s) =>
        manage && s.status === 'active' ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setForm({
                  id: s.id,
                  programId: s.programId,
                  academicSessionId: s.academicSessionId,
                  name: s.name,
                  capacity: s.capacity ? String(s.capacity) : '',
                });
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

  const canCreate = activePrograms.length > 0 && activeSessions.length > 0;

  return (
    <>
      <PageHeader
        title="Sections"
        description="A section is a class group, for example Section A of the 2026 BIT batch."
        action={
          manage ? (
            <Button
              disabled={!canCreate}
              onClick={() => {
                setFormError(null);
                setForm({
                  programId: programId || activePrograms[0]?.id || '',
                  academicSessionId: sessionId || activeSessions.find((s) => s.isCurrent)?.id || activeSessions[0]?.id || '',
                  name: '',
                  capacity: '',
                });
              }}
            >
              Add section
            </Button>
          ) : undefined
        }
      />

      {manage && !programs.loading && !sessions.loading && !canCreate ? (
        <div className="mb-4">
          <Alert variant="info">You need at least one active program and one active academic session first.</Alert>
        </div>
      ) : null}
      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Program"
          name="programFilter"
          value={programId}
          onChange={(e) => {
            setProgramId(e.target.value);
            setPage(1);
          }}
          options={[{ value: '', label: 'All programs' }, ...programs.items.map((p) => ({ value: p.id, label: p.name }))]}
        />
        <SelectField
          label="Session"
          name="sessionFilter"
          value={sessionId}
          onChange={(e) => {
            setSessionId(e.target.value);
            setPage(1);
          }}
          options={[{ value: '', label: 'All sessions' }, ...sessions.items.map((s) => ({ value: s.id, label: s.name }))]}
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
        rowKey={(s) => s.id}
        loading={list.loading}
        error={list.error}
        meta={list.meta}
        onPage={setPage}
        emptyTitle="No sections found"
        emptyHint={manage ? 'Add sections for each program and session.' : undefined}
      />

      <Modal open={form !== null} title={form?.id ? 'Edit section' : 'Add section'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Program"
                name="programId"
                value={form.programId}
                disabled={!!form.id}
                onChange={(e) => setForm({ ...form, programId: e.target.value })}
                options={(form.id ? programs.items : activePrograms).map((p) => ({ value: p.id, label: p.name }))}
              />
              <SelectField
                label="Session"
                name="academicSessionId"
                value={form.academicSessionId}
                disabled={!!form.id}
                onChange={(e) => setForm({ ...form, academicSessionId: e.target.value })}
                options={(form.id ? sessions.items : activeSessions).map((s) => ({ value: s.id, label: s.name }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Section name"
                name="name"
                required
                placeholder="A"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Field
                label="Capacity (optional)"
                name="capacity"
                type="number"
                min={1}
                max={500}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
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
        title="Archive section"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      >
        Section {archiving?.name} will no longer be available for new enrollments. Existing records are kept.
      </ConfirmDialog>
    </>
  );
}