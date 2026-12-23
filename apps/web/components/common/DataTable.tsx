'use client';

import type { ReactNode } from 'react';
import type { ListMeta } from '@/lib/hooks';
import { Alert } from './Alert';
import { Button } from './Button';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  emptyTitle: string;
  emptyHint?: string;
  meta?: ListMeta | null;
  onPage?: (page: number) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error,
  emptyTitle,
  emptyHint,
  meta,
  onPage,
}: DataTableProps<T>) {
  if (error) return <Alert>{error}</Alert>;

  if (loading && rows.length === 0) {
    return (
      <div className="space-y-2" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-200/70" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="text-sm font-medium text-slate-700">{emptyTitle}</p>
        {emptyHint ? <p className="mt-1 text-sm text-slate-500">{emptyHint}</p> : null}
      </div>
    );
  }

  return (
    <div className={loading ? 'opacity-60 transition-opacity' : undefined}>
      {/* Desktop: table */}
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className="px-4 py-3 font-medium">
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="hover:bg-slate-50">
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3 align-middle text-slate-800">
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards */}
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} className="rounded-xl border border-slate-200 bg-white p-4">
            {columns.map((c) => (
              <div key={c.key} className="flex items-start justify-between gap-3 py-1 text-sm">
                {c.header ? <span className="text-slate-500">{c.header}</span> : <span />}
                <span className="text-right text-slate-800">{c.cell(row)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>

      {meta && meta.totalPages > 1 && onPage ? (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} total)
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
              Previous
            </Button>
            <Button variant="secondary" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}