'use client';

import QRCode from 'qrcode';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/common/Alert';
import { AuthCard } from '@/components/common/AuthCard';
import { Button } from '@/components/common/Button';
import { Field } from '@/components/common/Field';
import { api, errorMessage } from '@/lib/api';

type Stage = 'password' | 'setup' | 'code';

interface LoginResult {
  step: 'mfa_required' | 'mfa_setup_required';
  mfaToken: string;
}

interface SetupResult {
  secret: string;
  otpauthUrl: string;
}

export default function PlatformLoginPage() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [setup, setSetup] = useState<(SetupResult & { qr: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function startOver() {
    setStage('password');
    setPassword('');
    setCode('');
    setMfaToken('');
    setSetup(null);
    setError(null);
  }

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const login = await api<LoginResult>('/platform/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setPassword('');
      setMfaToken(login.data.mfaToken);

      if (login.data.step === 'mfa_setup_required') {
        const res = await api<SetupResult>('/platform/auth/mfa/setup', {
          method: 'POST',
          body: JSON.stringify({ mfaToken: login.data.mfaToken }),
        });
        // QR browser bhitrai banchha; secret kunai bahira service ma jaadaina.
        const qr = await QRCode.toDataURL(res.data.otpauthUrl, { width: 224, margin: 1 });
        setSetup({ ...res.data, qr });
        setStage('setup');
      } else {
        setStage('code');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const path = stage === 'setup' ? '/platform/auth/mfa/enable' : '/platform/auth/mfa/verify';
      await api(path, { method: 'POST', body: JSON.stringify({ mfaToken, code }) });
      router.push('/platform');
    } catch (err) {
      setError(errorMessage(err));
      setCode('');
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Platform admin"
      subtitle={
        stage === 'password'
          ? 'Sign in to manage CollegeOS.'
          : stage === 'setup'
            ? 'Set up two-factor authentication.'
            : 'Enter the 6-digit code from your authenticator app.'
      }
    >
      {stage === 'password' ? (
        <form onSubmit={onPassword} className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" loading={loading} className="w-full">
            Continue
          </Button>
        </form>
      ) : (
        <form onSubmit={onCode} className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}

          {stage === 'setup' && setup ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                1. Open Google Authenticator, Microsoft Authenticator or Authy and scan this QR code.
              </p>
              <div className="flex justify-center rounded-lg border border-slate-200 bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={setup.qr} alt="Authenticator QR code" width={224} height={224} />
              </div>
              <details className="text-sm text-slate-600">
                <summary className="cursor-pointer text-blue-600">Cannot scan? Enter the key manually</summary>
                <p className="mt-2 break-all rounded bg-slate-100 p-2 font-mono text-xs">{setup.secret}</p>
              </details>
              <p className="text-sm text-slate-600">2. Enter the 6-digit code shown in the app.</p>
            </div>
          ) : null}

          <Field
            label="6-digit code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <Button type="submit" loading={loading} disabled={code.length !== 6} className="w-full">
            {stage === 'setup' ? 'Enable and sign in' : 'Verify'}
          </Button>
          <button type="button" onClick={startOver} className="w-full text-sm text-slate-500 hover:underline">
            Start over
          </button>
        </form>
      )}
    </AuthCard>
  );
}