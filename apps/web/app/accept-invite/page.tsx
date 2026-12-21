'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { Alert } from '@/components/common/Alert';
import { AuthCard } from '@/components/common/AuthCard';
import { Button } from '@/components/common/Button';
import { Field } from '@/components/common/Field';
import { api, errorMessage } from '@/lib/api';

interface Preview {
  college: { name: string; subdomain: string };
  email: string;
  roleName: string;
  hasAccount: boolean;
}

type Stage = 'loading' | 'ready' | 'invalid' | 'done';

function AcceptForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [stage, setStage] = useState<Stage>('loading');
  const [info, setInfo] = useState<Preview | null>(null);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setStage('invalid');
      return;
    }
    api<Preview>(`/invitations/preview?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setInfo(res.data);
        setStage('ready');
      })
      .catch(() => setStage('invalid'));
  }, [token]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!info) return;
    setError(null);
    if (password.length < 10) return setError('Password must be at least 10 characters.');
    if (!info.hasAccount && password !== confirm) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await api('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token, password, ...(info.hasAccount ? {} : { fullName }) }),
      });
      setStage('done');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  if (stage === 'loading') return <p className="text-sm text-slate-500">Loading...</p>;
  if (stage === 'invalid') {
    return <Alert>This invitation link is invalid or has expired. Ask your college for a new one.</Alert>;
  }
  if (stage === 'done') {
    return (
      <div className="space-y-4">
        <Alert variant="success">You have joined {info?.college.name}. You can sign in now.</Alert>
        <Link className="text-sm text-blue-600 hover:underline" href="/login">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="text-sm text-slate-600">
        You have been invited to <strong>{info?.college.name}</strong> as <strong>{info?.roleName}</strong>.
      </p>
      {error ? <Alert>{error}</Alert> : null}
      <Field label="Email" name="email" value={info?.email ?? ''} readOnly />
      {info && !info.hasAccount ? (
        <Field
          label="Your full name"
          name="fullName"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      ) : null}
      <Field
        label={info?.hasAccount ? 'Your current password' : 'Create a password'}
        name="password"
        type="password"
        autoComplete={info?.hasAccount ? 'current-password' : 'new-password'}
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {info && !info.hasAccount ? (
        <Field
          label="Confirm password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      ) : null}
      <Button type="submit" loading={loading} className="w-full">
        Accept invitation
      </Button>
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <AuthCard title="Join your college" subtitle="Accept your invitation to continue.">
      <Suspense fallback={null}>
        <AcceptForm />
      </Suspense>
    </AuthCard>
  );
}