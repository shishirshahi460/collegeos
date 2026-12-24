'use client';

import Link from 'next/link';
import { PERMISSIONS } from '@collegeos/permissions';
import { PageHeader } from '@/components/common/PageHeader';
import { useList } from '@/lib/hooks';
import { DateText } from '@/components/common/DateText';
import { useTenant } from '@/lib/tenant-context';

interface SessionRow {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

function Stat({ label, value, href }: { label: string; value: string | number; href?: string }) {
  const body = (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{value}</p>
    </div>
  );
  return href ? (
    <Link href={href} className="block transition hover:opacity-90">
      {body}
    </Link>
  ) : (
    body
  );
}

export default function DashboardPage() {
  const { me, can } = useTenant();
  const academics = can(PERMISSIONS.ACADEMICS_VIEW);
  const members = can(PERMISSIONS.MEMBERS_VIEW);

  const departments = useList<unknown>('/departments', { status: 'active', limit: 1 }, academics);
  const programs = useList<unknown>('/programs', { status: 'active', limit: 1 }, academics);
  const sessions = useList<SessionRow>('/academic-sessions', { status: 'active', limit: 100 }, academics);
  const people = useList<unknown>('/tenant/members', { limit: 1 }, members);

  const current = sessions.items.find((s) => s.isCurrent);

  return (
    <>
      <PageHeader title={me.college.name} description={`${me.college.subdomain}.collegeos.com`} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {academics ? (
          <>
            <Stat label="Departments" value={departments.meta?.total ?? '-'} href="/app/departments" />
            <Stat label="Programs" value={programs.meta?.total ?? '-'} href="/app/programs" />
          </>
        ) : null}
        {members ? <Stat label="Members" value={people.meta?.total ?? '-'} href="/app/members" /> : null}
      </div>

      {academics ? (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Current academic session</h2>
          {sessions.loading ? (
            <p className="mt-2 text-sm text-slate-500">Loading...</p>
          ) : current ? (
            <p className="mt-2 text-sm text-slate-700">
              <span className="font-medium">{current.name}</span> (<DateText value={current.startDate} /> to <DateText value={current.endDate} />)
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              No current session is set.{' '}
              <Link className="text-blue-600 hover:underline" href="/app/sessions">
                Set one
              </Link>
            </p>
          )}
        </section>
      ) : (
        <p className="mt-6 text-sm text-slate-500">Welcome. Your role does not include academic management screens.</p>
      )}
    </>
  );
}