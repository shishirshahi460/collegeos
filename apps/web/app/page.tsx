import Link from 'next/link';
import { api } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let status = 'unreachable';
  try {
    const res = await api<{ mongo: string }>('/health/ready', { cache: 'no-store' });
    status = res.data.mongo === 'up' ? 'connected' : 'degraded';
  } catch {}
  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-semibold text-slate-900">CollegeOS</h1>
      <p className="mt-1 text-sm text-slate-500">API status: {status}</p>
      <div className="mt-6 flex flex-col gap-2 text-sm">
        <Link className="text-blue-600 hover:underline" href="/login">
          College login
        </Link>
        <Link className="text-blue-600 hover:underline" href="/platform/login">
          Platform admin login
        </Link>
      </div>
    </main>
  );
}