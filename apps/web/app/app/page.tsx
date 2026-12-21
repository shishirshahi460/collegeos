'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PERMISSIONS } from '@collegeos/permissions';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { api, ApiRequestError, browserTenantSlug, errorMessage } from '@/lib/api';

interface TenantMe {
  college: { id: string; name: string; subdomain: string };
  roles: { id: string; key?: string; name: string }[];
  permissions: string[];
}

interface Department {
  id: string;
  name: string;
  code: string;
  status: string;
}

export default function CollegeHome() {
  const router = useRouter();
  const [me, setMe] = useState<TenantMe | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [wrongPlace, setWrongPlace] = useState(false);

  useEffect(() => {
    if (!browserTenantSlug()) {
      setWrongPlace(true);
      return;
    }
    (async () => {
      try {
        const res = await api<TenantMe>('/tenant/me');
        setMe(res.data);
        if (res.data.permissions.includes(PERMISSIONS.ACADEMICS_VIEW)) {
          const d = await api<Department[]>('/departments');
          setDepartments(d.data);
        }
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(errorMessage(err));
      }
    })();
  }, [router]);

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // API pugena bhane pani login page ma pharkane
    } finally {
      router.replace('/login');
    }
  }

  if (wrongPlace) {
    return (
      <main className="mx-auto max-w-md p-8 text-sm text-slate-600">
        Open this page from your college address, for example texas.localhost:3000.
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-600">CollegeOS</p>
            <h1 className="text-2xl font-semibold text-slate-900">{me?.college.name ?? 'College workspace'}</h1>
          </div>
          <Button variant="secondary" onClick={logout}>
            Sign out
          </Button>
        </header>

        {error ? (
          <div className="space-y-3">
            <Alert>{error}</Alert>
            <p className="text-sm text-slate-500">
              If this is the wrong account, sign out and sign in with the account for this college.
            </p>
          </div>
        ) : null}

        {me ? (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Your role</p>
              <p className="text-lg font-medium text-slate-900">{me.roles.map((r) => r.name).join(', ') || '-'}</p>
              <p className="mt-1 text-xs text-slate-500">{me.permissions.length} permissions</p>
              {me.permissions.includes(PERMISSIONS.MEMBERS_VIEW) ? (
                <Link className="mt-3 inline-block text-sm text-blue-600 hover:underline" href="/app/members">
                  Members and invitations
                </Link>
              ) : null}
            </section>

            {me.permissions.includes(PERMISSIONS.ACADEMICS_VIEW) ? (
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-slate-900">Departments</h2>
                {departments.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No departments yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {departments.map((d) => (
                      <li key={d.id} className="flex items-center justify-between py-2 text-sm">
                        <span className="text-slate-800">{d.name}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{d.code}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}