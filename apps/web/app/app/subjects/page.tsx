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

interface Subject {
  id: string;
  programId: string;
  termId: string;
  code: string;
  name: string;
  creditHours?: number;
  kind: string;
  fullMarks: number;
  passMarks?: number;
  internalMarks?: number;
  externalMarks?: number;
  status: string;
}
interface Program {
  id: string;
  name: string;
  code: string;
  status: string;
}
interface Term {
  id: string;
  programId: string;
  name: string;
  order: number;
  status: string;
}
interface FormState {
  id?: string;
  programId: string;
  termId: string;
  code: string;
  name: string;
  creditHours: string;
  kind: string;
  fullMarks: string;
  passMarks: string;
  internalMarks: string;
  externalMarks: string;
}

const num = (value: string) => (value.trim() === '' ? undefined : Number(value));
const str = (n?: number) => (n === undefined || n === null ? '' : String(n));

export default function SubjectsPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [search, setSearch] = useState('');
  const [programId, setProgramId] = useState('');
  const [termId, setTermId] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const programs = useList<Program>('/programs', { limit: 100 });
  const filterTerms = useList<Term>('/terms', { programId, limit: 100 });
  const list = useList<Subject>('/subjects', { page, limit: 20, search: debounced, programId, termId, status });

  const programName = new Map(programs.items.map((p) => [p.id, p.name]));
  const termName = new Map(filterTerms.items.map((t) => [t.id, t.name]));
  const activePrograms = programs.items.filter((p) => p.status === 'active');

  const [form, setForm] = useState<FormState | null>(null);
  const formTerms = useList<Term>('/terms', { programId: form?.programId, limit: 100, status: 'active' }, !!form?.programId);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Subject | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setFormError(null);
    setForm({
      programId: programId || activePrograms[0]?.id || '',
      termId: '',
      code: '',
      name: '',
      creditHours: '3',
      kind: 'compulsory',
      fullMarks: '100',
      passMarks: '40',
      internalMarks: '',
      externalMarks: '',
    });
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    if (!form.termId) {
      setFormError('Choose the semester or year this subject belongs to.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const common = {
        termId: form.termId,
        code: form.code,
        name: form.name,
        creditHours: num(form.creditHours),
        kind: form.kind,
        fullMarks: num(form.fullMarks),
        passMarks: num(form.passMarks),
        internalMarks: num(form.internalMarks),
        externalMarks: num(form.externalMarks),
      };
      if (form.id) {
        await api(`/subjects/${form.id}`, { method: 'PATCH', body: JSON.stringify(common) });
      } else {
        await api('/subjects', { method: 'POST', body: JSON.stringify({ programId: form.programId, ...common }) });
      }
      setNotice(form.id ? 'Subject updated.' : 'Subject created.');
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
      await api(`/subjects/${archiving.id}`, { method: 'DELETE' });
      setNotice('Subject archived.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setArchiving(null);
      setBusy(false);
    }
  }

  const columns: Column<Subject>[] = [
    {
      key: 'name',
      header: 'Subject',
      cell: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.name}</p>
          <p className="font-mono text-xs text-slate-500">{s.code}</p>
        </div>
      ),
    },
    { key: 'program', header: 'Program', cell: (s) => programName.get(s.programId) ?? '-' },
    { key: 'term', header: 'Period', cell: (s) => termName.get(s.termId) ?? '-' },
    {
      key: 'marks',
      header: 'Marks',
      cell: (s) => (
        <span className="tabular-nums">
          {s.fullMarks}
          {s.passMarks !== undefined && s.passMarks !== null ? ` (pass ${s.passMarks})` : ''}
        </span>
      ),
    },
    {
      key: 'kind',
      header: 'Type',
      cell: (s) => <StatusBadge status={s.kind === 'elective' ? 'pending' : 'active'} label={s.kind === 'elective' ? 'Elective' : 'Compulsory'} />,
    },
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
                  termId: s.termId,
                  code: s.code,
                  name: s.name,
                  creditHours: str(s.creditHours),
                  kind: s.kind,
                  fullMarks: str(s.fullMarks),
                  passMarks: str(s.passMarks),
                  internalMarks: str(s.internalMarks),
                  externalMarks: str(s.externalMarks),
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

  return (
    <>
      <PageHeader
        title="Subjects"
        description="Subjects belong to a program and one of its semesters or years."
        action={
          manage ? (
            <Button onClick={openCreate} disabled={activePrograms.length === 0}>
              Add subject
            </Button>
          ) : undefined
        }
      />

      {manage && !programs.loading && activePrograms.length === 0 ? (
        <div className="mb-4">
          <Alert variant="info">Create a program and generate its terms first.</Alert>
        </div>
      ) : null}
      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          label="Program"
          name="programFilter"
          value={programId}
          onChange={(e) => {
            setProgramId(e.target.value);
            setTermId('');
            setPage(1);
          }}
          options={[{ value: '', label: 'All programs' }, ...programs.items.map((p) => ({ value: p.id, label: p.name }))]}
        />
        <SelectField
          label="Period"
          name="termFilter"
          value={termId}
          disabled={!programId}
          onChange={(e) => {
            setTermId(e.target.value);
            setPage(1);
          }}
          options={[{ value: '', label: programId ? 'All periods' : 'Choose a program' }, ...filterTerms.items.map((t) => ({ value: t.id, label: t.name }))]}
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
        emptyTitle="No subjects found"
        emptyHint={manage ? 'Add the subjects taught in each semester.' : undefined}
      />

      <Modal open={form !== null} title={form?.id ? 'Edit subject' : 'Add subject'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Program"
                name="programId"
                value={form.programId}
                disabled={!!form.id}
                onChange={(e) => setForm({ ...form, programId: e.target.value, termId: '' })}
                options={(form.id ? programs.items : activePrograms).map((p) => ({ value: p.id, label: p.name }))}
              />
              <SelectField
                label="Semester or year"
                name="termId"
                value={form.termId}
                onChange={(e) => setForm({ ...form, termId: e.target.value })}
                options={[{ value: '', label: formTerms.loading ? 'Loading...' : 'Select' }, ...formTerms.items.map((t) => ({ value: t.id, label: t.name }))]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
              <Field
                label="Code"
                name="code"
                required
                placeholder="CSC101"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              />
              <Field
                label="Name"
                name="name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Credit hours"
                name="creditHours"
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={form.creditHours}
                onChange={(e) => setForm({ ...form, creditHours: e.target.value })}
              />
              <SelectField
                label="Type"
                name="kind"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
                options={[
                  { value: 'compulsory', label: 'Compulsory' },
                  { value: 'elective', label: 'Elective' },
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Full marks" name="fullMarks" type="number" min={1} value={form.fullMarks} onChange={(e) => setForm({ ...form, fullMarks: e.target.value })} />
              <Field label="Pass marks" name="passMarks" type="number" min={0} value={form.passMarks} onChange={(e) => setForm({ ...form, passMarks: e.target.value })} />
              <Field label="Internal" name="internalMarks" type="number" min={0} value={form.internalMarks} onChange={(e) => setForm({ ...form, internalMarks: e.target.value })} />
              <Field label="External" name="externalMarks" type="number" min={0} value={form.externalMarks} onChange={(e) => setForm({ ...form, externalMarks: e.target.value })} />
            </div>
            <p className="text-xs text-slate-500">Internal and external are optional. If you fill them, they must add up to the full marks.</p>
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
        title="Archive subject"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      >
        {archiving?.name} will no longer be offered. Existing records are kept.
      </ConfirmDialog>
    </>
  );
}