import { NextResponse, type NextRequest } from 'next/server';

const BASE = process.env.NEXT_PUBLIC_BASE_DOMAIN ?? 'localhost';
const RESERVED = new Set(['www', 'api', 'app', 'admin', 'platform']);

export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0];
  const sub = host.endsWith(`.${BASE}`) ? host.slice(0, -(BASE.length + 1)) : null;

  const headers = new Headers(req.headers);
  if (sub && !RESERVED.has(sub)) headers.set('x-tenant-slug', sub);
  else headers.delete('x-tenant-slug'); // client le pathayeko value kahile bharosa gardaina

  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/((?!_next|favicon.ico|.*\\..*).*)'] };