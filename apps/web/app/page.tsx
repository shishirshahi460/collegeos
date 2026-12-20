import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api } from '@/lib/api';
import { currentTenantSlug, resolveTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const slug = await currentTenantSlug();

  // ---------- College subdomain (texas.localhost:3000) ----------
  if (slug) {
    const tenant = await resolveTenant(slug);
    if (tenant.state === 'not_found') notFound();
    if (tenant.state === 'error') {
      return (
        <main className="mx-auto max-w-md p-8">
          <h1 className="text-xl font-semibold text-slate-900">Temporarily unavailable</h1>
          <p className="mt-2 text-sm text-slate-500">Please try again in a moment.</p>
        </main>
      );
    }
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-sm font-semibold text-blue-600">CollegeOS</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">{tenant.college.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{tenant.college.subdomain}.collegeos.com</p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  // ---------- Main site (localhost:3000) ----------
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