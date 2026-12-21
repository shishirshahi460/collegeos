'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PERMISSIONS } from '@collegeos/permissions';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Field } from '@/components/common/Field';
import { api, ApiRequestError, errorMessage } from '@/lib/api';

interface TenantMe {
  college: { name: string };
  permissions: string[];
}
interface Member {
  id: string;
  fullName?: string;
  email?: string;
  status: string;
  roles: { id: string; name: string }[];
}
interface PendingInvite {
  id: string;
  email: string;
  role: { name?: string };
  expiresAt: string;
}
interface RoleRow {
  id: string;
  key?: string;
  name: string;
  status: string;
  permissions: string[];
}

export default function MembersPage() {
  const router = useRouter();
  const [me, setMe] = useState<TenantMe | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const safe = async <T,>(request: Promise<{ data: T }>, fallback: T): Promise<T> => {
      try {
        return (await request).data;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          router.replace('/login');
        }
        return fallback;
      }
    };
    try {
      const m = await api<TenantMe>('/tenant/me');
      setMe(m.data);
      setMembers(await safe(api<Member[]>('/tenant/members'), []));
      setInvites(await safe(api<PendingInvite[]>('/tenant/invitations'), []));
      setRoles(await safe(api<RoleRow[]>('/tenant/roles'), []));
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

  const mine = new Set(me?.permissions ?? []);
  const canInvite = mine.has(PERMISSIONS.MEMBERS_INVITE);
  // Aafnu bhanda badhi permission bhako role dekhaudaina (server le pani rokchha).
  const assignable = roles.filter((r) => r.status === 'active' && r.permissions.every((p) => mine.has(p)));

  async function onInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api('/tenant/invitations', {
        method: 'POST',
        body: JSON.stringify({ email, roleKey: roleKey || assignable[0]?.key }),
      });
      setEmail('');
      setNotice('Invitation created. In development, the link is printed in the API terminal.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/tenant/invitations/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <Link className="text-sm text-blue-600 hover:underline" href="/app">
            Back to {me?.college.name ?? 'workspace'}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Members</h1>
        </header>

        {error ? <Alert>{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        {canInvite && assignable.length > 0 ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Invite someone</h2>
            <form onSubmit={onInvite} className="mt-4 grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
              <Field
                label="Email"
                name="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div>
                <label htmlFor="role" className="mb-1 block text-sm font-medium text-slate-700">
                  Role
                </label>
                <select
                  id="role"
                  value={roleKey || assignable[0]?.key || ''}
                  onChange={(e) => setRoleKey(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {assignable.map((r) => (
                    <option key={r.id} value={r.key}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" loading={busy}>
                Send invite
              </Button>
            </form>
          </section>
        ) : null}

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Current members</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">{m.fullName ?? '-'}</p>
                  <p className="text-xs text-slate-500">{m.email}</p>
                </div>
                <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                  {m.roles.map((r) => r.name).join(', ') || 'No role'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Pending invitations</h2>
          {invites.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No pending invitations.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{i.email}</p>
                    <p className="text-xs text-slate-500">
                      {i.role.name} | expires {new Date(i.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  {canInvite ? (
                    <Button variant="secondary" disabled={busy} onClick={() => revoke(i.id)}>
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}