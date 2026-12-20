'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { api, ApiRequestError, errorMessage } from '@/lib/api';

interface PlatformMe {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

export default function PlatformHome() {
  const router = useRouter();
  const [me, setMe] = useState<PlatformMe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<PlatformMe>('/platform/auth/me')
      .then((res) => setMe(res.data))
      .catch((err) => {
        if (err instanceof ApiRequestError && err.status === 401) {
          router.replace('/platform/login');
          return;
        }
        setError(errorMessage(err));
      });
  }, [router]);

  async function logout() {
    setBusy(true);
    try {
      await api('/platform/auth/logout', { method: 'POST' });
    } catch {
      // API pugena bhane pani login page ma pharkane
    } finally {
      router.replace('/platform/login');
    }
  }

  if (!me && !error) return <main className="p-8 text-sm text-slate-500">Loading...</main>;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-600">CollegeOS Platform</p>
            <h1 className="text-2xl font-semibold text-slate-900">Overview</h1>
          </div>
          <Button variant="secondary" onClick={logout} disabled={busy}>
            Sign out
          </Button>
        </header>
        {error ? <Alert>{error}</Alert> : null}
        {me ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-lg font-medium text-slate-900">{me.fullName}</p>
            <p className="text-sm text-slate-500">
              {me.email} | {me.role}
            </p>
            <p className="mt-4 text-sm text-slate-500">
              College management comes in Phase 3.
            </p>
          </section>
        ) : null}
      </div>
    </main>
  );
}