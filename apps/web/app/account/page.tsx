'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { api, ApiRequestError, errorMessage } from '@/lib/api';

interface Me {
  id: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
}

interface SessionRow {
  id: string;
  ip?: string;
  userAgent?: string;
  lastUsedAt?: string;
  expiresAt: string;
  current: boolean;
}

const fmt = (value?: string) => (value ? new Date(value).toLocaleString() : '-');

export default function AccountPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, s] = await Promise.all([api<Me>('/auth/me'), api<SessionRow[]>('/auth/sessions')]);
      setMe(m.data);
      setSessions(s.data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(errorMessage(err));
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // API pugena bhane pani login page ma pharkane
    } finally {
      router.replace('/login');
    }
  }

  if (!me && !error) {
    return <main className="p-8 text-sm text-slate-500">Loading...</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-600">CollegeOS</p>
            <h1 className="text-2xl font-semibold text-slate-900">My account</h1>
          </div>
          <Button variant="secondary" onClick={logout} disabled={busy}>
            Sign out
          </Button>
        </header>

        {error ? <Alert>{error}</Alert> : null}

        {me ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-lg font-medium text-slate-900">{me.fullName}</p>
            <p className="text-sm text-slate-500">{me.email}</p>
          </section>
        ) : null}

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Active sessions</h2>
              <p className="text-sm text-slate-500">Devices currently signed in to your account.</p>
            </div>
            <Button
              variant="secondary"
              disabled={busy || sessions.length < 2}
              onClick={() => run(() => api('/auth/sessions/revoke-others', { method: 'POST' }))}
            >
              Sign out other devices
            </Button>
          </div>

          <ul className="mt-4 divide-y divide-slate-100">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {s.userAgent ? s.userAgent.slice(0, 70) : 'Unknown device'}
                  </p>
                  <p className="text-xs text-slate-500">
                    IP {s.ip ?? '-'} | last used {fmt(s.lastUsedAt)}
                  </p>
                </div>
                {s.current ? (
                  <span className="rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700">
                    This device
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => run(() => api(`/auth/sessions/${s.id}`, { method: 'DELETE' }))}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}