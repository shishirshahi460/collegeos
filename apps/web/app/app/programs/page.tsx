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

interface Program {
  id: string;
  name: string;
  code: string;
  departmentId: string;
  structureType: string;
  periodCount: number;
  durationYears?: number;
  creditSystem: boolean;
  status: string;
}

interface Department {
  id: string;
  name: string;
  status: string;
}

interface FormState {
  id?: string;
  name: string;
  code: string;
  departmentId: string;
  structureType: string;
  periodCount: string;
  durationYears: string;
  creditSystem: boolean;
}

const STRUCTURES = [
  { value: 'semester', label: 'Semester based' },
  { value: 'annual', label: 'Annual (year) based' },
  { value: 'term', label: 'Term based' },
  { value: 'custom', label: 'Custom' },
];

const UNIT: Record<string, string> = { semester: 'semesters', annual: 'years', term: 'terms', custom: 'periods' };

export default function ProgramsPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);
  const list = useList<Program>('/programs', { page, limit: 20, search: debounced, status });
  const departments = useList<Department>('/departments', { limit: 100 });

  const deptName = new Map(departments.items.map((d) => [d.id, d.name]));
  const activeDepartments = departments.items.filter((d) => d.status === 'active');

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Program | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setFormError(null);
    setForm({
      name: '',
      code: '',
      departmentId: activeDepartments[0]?.id ?? '',
      structureType: 'semester',
      periodCount: '8',
      durationYears: '',
      creditSystem: false,
    });
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const periods = Number(form.periodCount);
    if (!Number.isInteger(periods) || periods < 1 || periods > 20) {
      setFormError('Number of periods must be between 1 and 20.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const body = {
        name: form.name,
        code: form.code,
        departmentId: form.departmentId,
        structureType: form.structureType,
        periodCount: periods,
        creditSystem: form.creditSystem,
        ...(form.durationYears ? { durationYears: Number(form.durationYears) } : {}),
      };
      if (form.id) await api(`/programs/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/programs', { method: 'POST', body: JSON.stringify(body) });
      setNotice(form.id ? 'Program updated.' : 'Program created. You can now generate its terms.');
      setForm(null);
      list.reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function generateTerms(program: Program) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ created: unknown[]; skipped: number }>(`/programs/${program.id}/generate-terms`, {
        method: 'POST',
      });
      setNotice(
        `${program.name}: ${res.data.created.length} term(s) created${
          res.data.skipped > 0 ? `, ${res.data.skipped} already existed` : ''
        }.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!archiving) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/programs/${archiving.id}`, { method: 'DELETE' });
      setNotice('Program archived.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setArchiving(null);
      setBusy(false);
    }
  }

  const columns: Column<Program>[] = [
    {
      key: 'name',
      header: 'Program',
      cell: (p) => (
        <div>
          <p className="font-medium text-slate-900">{p.name}</p>
          <p className="font-mono text-xs text-slate-500">{p.code}</p>
        </div>
      ),
    },
    { key: 'department', header: 'Department', cell: (p) => deptName.get(p.departmentId) ?? '-' },
    {
      key: 'structure',
      header: 'Structure',
      cell: (p) => (
        <span className="tabular-nums">
          {p.periodCount} {UNIT[p.structureType] ?? 'periods'}
        </span>
      ),
    },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'actions',
      header: '',
      cell: (p) =>
        manage && p.status === 'active' ? (
          <div className="flex flex-wrap justify-end gap-2">
            {p.structureType !== 'custom' ? (
              <Button variant="secondary" disabled={busy} onClick={() => generateTerms(p)}>
                Generate terms
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setForm({
                  id: p.id,
                  name: p.name,
                  code: p.code,
                  departmentId: p.departmentId,
                  structureType: p.structureType,
                  periodCount: String(p.periodCount),
                  durationYears: p.durationYears ? String(p.durationYears) : '',
                  creditSystem: p.creditSystem,
                });
              }}
            >
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setArchiving(p)}>
              Archive
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Programs"
        description="A program is a course of study, for example BIT with 8 semesters or BBA with 4 years."
        action={
          manage ? (
            <Button onClick={openCreate} disabled={activeDepartments.length === 0}>
              Add program
            </Button>
          ) : undefined
        }
      />

      {manage && !departments.loading && activeDepartments.length === 0 ? (
        <div className="mb-4">
          <Alert variant="info">Create a department first. Every program belongs to a department.</Alert>
        </div>
      ) : null}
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
        rowKey={(p) => p.id}
        loading={list.loading}
        error={list.error}
        meta={list.meta}
        onPage={setPage}
        emptyTitle="No programs found"
        emptyHint={manage ? 'Add a program to define semesters or years.' : undefined}
      />

      <Modal open={form !== null} title={form?.id ? 'Edit program' : 'Add program'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <Field
              label="Name"
              name="name"
              required
              placeholder="Bachelor of Information Technology"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Code"
                name="code"
                required
                placeholder="BIT"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              />
              <SelectField
                label="Department"
                name="departmentId"
                required
                value={form.departmentId}
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                options={activeDepartments.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                label="Structure"
                name="structureType"
                value={form.structureType}
                onChange={(e) => setForm({ ...form, structureType: e.target.value })}
                options={STRUCTURES}
              />
              <Field
                label="Number of periods"
                name="periodCount"
                type="number"
                min={1}
                max={20}
                required
                value={form.periodCount}
                onChange={(e) => setForm({ ...form, periodCount: e.target.value })}
              />
              <Field
                label="Years (optional)"
                name="durationYears"
                type="number"
                step="0.5"
                min={0.5}
                max={10}
                value={form.durationYears}
                onChange={(e) => setForm({ ...form, durationYears: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.creditSystem}
                onChange={(e) => setForm({ ...form, creditSystem: e.target.checked })}
              />
              This program uses a credit system
            </label>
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
        title="Archive program"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      >
        {archiving?.name} will no longer accept new subjects or sections. Existing records are kept.
      </ConfirmDialog>
    </>
  );
}