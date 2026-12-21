import type { ApiError, ApiSuccess } from '@collegeos/shared-types';

const isServer = typeof window === 'undefined';
// Server: API ma sidhai. Browser: same-origin /api (next.config.ts le proxy garchha).
const BASE = isServer ? process.env.API_INTERNAL_URL! : '/api';
const BASE_DOMAIN = process.env.NEXT_PUBLIC_BASE_DOMAIN ?? 'localhost';
const RESERVED = ['www', 'api', 'app', 'admin', 'platform'];

/** texas.localhost -> "texas". Yo sirf college chinna; adhikar membership bata aaucha. */
export function browserTenantSlug(): string | null {
  if (isServer) return null;
  const host = window.location.hostname;
  if (!host.endsWith(`.${BASE_DOMAIN}`)) return null;
  const sub = host.slice(0, -(BASE_DOMAIN.length + 1));
  return sub && !RESERVED.includes(sub) ? sub : null;
}

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public body: ApiError,
  ) {
    super(body.message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<ApiSuccess<T>> {
  const slug = browserTenantSlug();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(slug ? { 'x-tenant-slug': slug } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await res.json();
  if (!res.ok) throw new ApiRequestError(res.status, body as ApiError);
  return body as ApiSuccess<T>;
}

/** Error lai user le bujhne message ma badalchha. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    const details = err.body.details;
    if (Array.isArray(details) && details.length > 0) return String(details[0]);
    return err.body.message;
  }
  return 'Cannot reach the server. Please try again.';
}