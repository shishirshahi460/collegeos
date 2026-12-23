'use client';

import { Award, BookOpen, Building2, CalendarDays, GraduationCap, Layers, LayoutDashboard, LogOut, Menu, Settings, ShieldCheck, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { api, ApiRequestError, browserTenantSlug, errorMessage } from '@/lib/api';
import { TenantProvider, type TenantMe } from '@/lib/tenant-context';
import { NAV, type NavItem } from './nav';

const ICONS: Record<NavItem['icon'], typeof Menu> = {
  dashboard: LayoutDashboard,
  members: Users,
  departments: Building2,
  programs: GraduationCap,
  sessions: CalendarDays,
  subjects: BookOpen,
  sections: Layers,
  grading: Award,
  roles: ShieldCheck,
  settings: Settings,
};

type State = 'loading' | 'ready' | 'no_college' | 'denied' | 'error';

function NavList({ items, pathname }: { items: NavItem[]; pathname: string }) {
  return (
    <nav className="flex-1 space-y-1 p-3" aria-label="Main">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === '/app' ? pathname === '/app' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
              active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function CollegeShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<TenantMe | null>(null);
  const [state, setState] = useState<State>('loading');
  const [message, setMessage] = useState('');
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (!browserTenantSlug()) {
      setState('no_college');
      return;
    }
    api<TenantMe>('/tenant/me')
      .then((res) => {
        setMe(res.data);
        setState('ready');
      })
      .catch((err) => {
        if (err instanceof ApiRequestError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setMessage(errorMessage(err));
        setState(err instanceof ApiRequestError && err.status === 403 ? 'denied' : 'error');
      });
  }, [router]);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);

  const value = useMemo(() => {
    if (!me) return null;
    const granted = new Set(me.permissions);
    return { me, can: (permission: string) => granted.has(permission) };
  }, [me]);

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // API pugena bhane pani login page ma pharkane
    } finally {
      router.replace('/login');
    }
  }

  if (state === 'loading') return <main className="p-8 text-sm text-slate-500">Loading...</main>;

  if (state === 'no_college') {
    return (
      <main className="mx-auto max-w-md p-8 text-sm text-slate-600">
        Open this page from your college address, for example texas.localhost:3000.
      </main>
    );
  }

  if (state !== 'ready' || !value) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-8">
        <Alert>{message}</Alert>
        <p className="text-sm text-slate-500">
          {state === 'denied'
            ? 'This account does not have access to this college. Sign out and use the account for this college.'
            : 'Something went wrong. Please try again.'}
        </p>
        <Button variant="secondary" onClick={logout}>
          Sign out
        </Button>
      </main>
    );
  }

  const items = NAV.filter((item) => value.can(item.permission));

  return (
    <TenantProvider value={value}>
      <div className="min-h-screen bg-slate-50">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
          <div className="flex h-16 flex-col justify-center border-b border-slate-200 px-5">
            <p className="text-xs font-semibold text-blue-600">CollegeOS</p>
            <p className="truncate text-sm font-semibold text-slate-900">{value.me.college.name}</p>
          </div>
          <NavList items={items} pathname={pathname} />
        </aside>

        {drawer ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/40" onClick={() => setDrawer(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white shadow-lg">
              <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
                <p className="truncate text-sm font-semibold text-slate-900">{value.me.college.name}</p>
                <button type="button" aria-label="Close menu" onClick={() => setDrawer(false)}>
                  <X size={20} />
                </button>
              </div>
              <NavList items={items} pathname={pathname} />
            </aside>
          </div>
        ) : null}

        <div className="lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open menu"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
                onClick={() => setDrawer(true)}
              >
                <Menu size={20} />
              </button>
              <p className="text-sm text-slate-500">
                {value.me.roles.map((r) => r.name).join(', ') || 'Member'}
              </p>
            </div>
            <Button variant="secondary" onClick={logout}>
              <LogOut size={16} className="mr-2" aria-hidden="true" />
              Sign out
            </Button>
          </header>
          <main className="p-4 sm:p-6 lg:p-8">
            <div className="mx-auto max-w-5xl">{children}</div>
          </main>
        </div>
      </div>
    </TenantProvider>
  );
}