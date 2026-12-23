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

interface Band {
  grade: string;
  minPercent: number;
  gradePoint: number;
}
interface Scheme {
  id: string;
  name: string;
  code: string;
  maxGpa: number;
  passPercent: number;
  scale: Band[];
  status: string;
}
interface Program {
  id: string;
  name: string;
  code: string;
  status: string;
  gradingSchemeId: string | null;
}
interface BandForm {
  grade: string;
  minPercent: string;
  gradePoint: string;
}
interface FormState {
  id?: string;
  name: string;
  code: string;
  maxGpa: string;
  passPercent: string;
  scale: BandForm[];
}

const STANDARD: BandForm[] = [
  { grade: 'A', minPercent: '80', gradePoint: '4' },
  { grade: 'B', minPercent: '60', gradePoint: '3' },
  { grade: 'C', minPercent: '40', gradePoint: '2' },
  { grade: 'F', minPercent: '0', gradePoint: '0' },
];

export default function GradingPage() {
  const { can } = useTenant();
  const manage = can(PERMISSIONS.ACADEMICS_MANAGE);

  const [page, setPage] = useState(1);
  const schemes = useList<Scheme>('/grading-schemes', { page, limit: 20 });
  const allSchemes = useList<Scheme>('/grading-schemes', { limit: 100, status: 'active' });
  const programs = useList<Program>('/programs', { limit: 100, status: 'active' });

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<Scheme | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reloadAll() {
    schemes.reload();
    allSchemes.reload();
    programs.reload();
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setFormError(null);
    try {
      const body = {
        name: form.name,
        code: form.code,
        maxGpa: Number(form.maxGpa),
        passPercent: Number(form.passPercent),
        scale: form.scale.map((b) => ({
          grade: b.grade,
          minPercent: Number(b.minPercent),
          gradePoint: Number(b.gradePoint),
        })),
      };
      if (form.id) await api(`/grading-schemes/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/grading-schemes', { method: 'POST', body: JSON.stringify(body) });
      setNotice(form.id ? 'Grading scheme updated.' : 'Grading scheme created.');
      setForm(null);
      reloadAll();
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
      await api(`/grading-schemes/${archiving.id}`, { method: 'DELETE' });
      setNotice('Grading scheme archived.');
      reloadAll();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setArchiving(null);
      setBusy(false);
    }
  }

  async function assign(program: Program, gradingSchemeId: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/programs/${program.id}/grading-scheme`, {
        method: 'PUT',
        body: JSON.stringify({ gradingSchemeId: gradingSchemeId || null }),
      });
      setNotice(`Grading updated for ${program.name}.`);
      programs.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function setBand(index: number, patch: Partial<BandForm>) {
    if (!form) return;
    setForm({ ...form, scale: form.scale.map((b, i) => (i === index ? { ...b, ...patch } : b)) });
  }

  const schemeColumns: Column<Scheme>[] = [
    {
      key: 'name',
      header: 'Scheme',
      cell: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.name}</p>
          <p className="font-mono text-xs text-slate-500">{s.code}</p>
        </div>
      ),
    },
    { key: 'gpa', header: 'Max GPA', cell: (s) => <span className="tabular-nums">{s.maxGpa}</span> },
    { key: 'pass', header: 'Pass', cell: (s) => <span className="tabular-nums">{s.passPercent}%</span> },
    {
      key: 'scale',
      header: 'Grades',
      cell: (s) => (
        <span className="text-xs text-slate-600">
          {s.scale.map((b) => `${b.grade} ${b.minPercent}%+`).join(', ')}
        </span>
      ),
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
                  name: s.name,
                  code: s.code,
                  maxGpa: String(s.maxGpa),
                  passPercent: String(s.passPercent),
                  scale: s.scale.map((b) => ({
                    grade: b.grade,
                    minPercent: String(b.minPercent),
                    gradePoint: String(b.gradePoint),
                  })),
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

  const programColumns: Column<Program>[] = [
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
    {
      key: 'scheme',
      header: 'Grading scheme',
      cell: (p) =>
        manage ? (
          <select
            aria-label={`Grading scheme for ${p.name}`}
            value={p.gradingSchemeId ?? ''}
            disabled={busy}
            onChange={(e) => assign(p, e.target.value)}
            className="h-9 w-full max-w-xs rounded-lg border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">Not set</option>
            {allSchemes.items.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{allSchemes.items.find((s) => s.id === p.gradingSchemeId)?.name ?? 'Not set'}</span>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Grading"
        description="Define how percentages turn into grades and GPA. Each program uses one scheme."
        action={
          manage ? (
            <Button
              onClick={() => {
                setFormError(null);
                setForm({ name: '', code: '', maxGpa: '4', passPercent: '40', scale: STANDARD.map((b) => ({ ...b })) });
              }}
            >
              Add scheme
            </Button>
          ) : undefined
        }
      />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}

      <DataTable
        columns={schemeColumns}
        rows={schemes.items}
        rowKey={(s) => s.id}
        loading={schemes.loading}
        error={schemes.error}
        meta={schemes.meta}
        onPage={setPage}
        emptyTitle="No grading schemes yet"
        emptyHint={manage ? 'Add a scheme, then choose it for each program below.' : undefined}
      />

      <h2 className="mb-3 mt-8 text-lg font-semibold text-slate-900">Scheme for each program</h2>
      <DataTable
        columns={programColumns}
        rows={programs.items}
        rowKey={(p) => p.id}
        loading={programs.loading}
        error={programs.error}
        emptyTitle="No active programs"
        emptyHint="Create a program first."
      />

      <Modal open={form !== null} title={form?.id ? 'Edit grading scheme' : 'Add grading scheme'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {formError ? <Alert>{formError}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
              <Field label="Name" name="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Field
                label="Code"
                name="code"
                required
                placeholder="PCT"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Maximum GPA" name="maxGpa" type="number" step="0.1" min={1} max={10} required value={form.maxGpa} onChange={(e) => setForm({ ...form, maxGpa: e.target.value })} />
              <Field label="Pass percentage" name="passPercent" type="number" min={0} max={100} required value={form.passPercent} onChange={(e) => setForm({ ...form, passPercent: e.target.value })} />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Grades</p>
                <button
                  type="button"
                  className="text-xs text-blue-600 hover:underline"
                  onClick={() => setForm({ ...form, scale: STANDARD.map((b) => ({ ...b })) })}
                >
                  Use standard scale
                </button>
              </div>
              <div className="space-y-2">
                {form.scale.map((band, index) => (
                  <div key={index} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                    <Field label={index === 0 ? 'Grade' : ''} name={`grade${index}`} aria-label="Grade" required maxLength={4} value={band.grade} onChange={(e) => setBand(index, { grade: e.target.value })} />
                    <Field label={index === 0 ? 'From %' : ''} name={`min${index}`} aria-label="From percent" type="number" min={0} max={100} step="0.01" required value={band.minPercent} onChange={(e) => setBand(index, { minPercent: e.target.value })} />
                    <Field label={index === 0 ? 'Grade point' : ''} name={`gp${index}`} aria-label="Grade point" type="number" min={0} step="0.01" required value={band.gradePoint} onChange={(e) => setBand(index, { gradePoint: e.target.value })} />
                    <Button
                      variant="secondary"
                      disabled={form.scale.length <= 2}
                      aria-label="Remove grade"
                      onClick={() => setForm({ ...form, scale: form.scale.filter((_, i) => i !== index) })}
                    >
                      X
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                variant="secondary"
                className="mt-3"
                disabled={form.scale.length >= 20}
                onClick={() => setForm({ ...form, scale: [...form.scale, { grade: '', minPercent: '', gradePoint: '' }] })}
              >
                Add grade
              </Button>
              <p className="mt-2 text-xs text-slate-500">The lowest grade must start at 0%. Higher percentages must not give a lower grade point.</p>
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
        title="Archive grading scheme"
        confirmLabel="Archive"
        danger
        loading={busy}
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      >
        {archiving?.name} cannot be archived while an active program still uses it.
      </ConfirmDialog>
    </>
  );
}