import type { ApiSuccess } from '@collegeos/shared-types';
import { headers } from 'next/headers';

export interface TenantCollege {
  name: string;
  subdomain: string;
}

export type TenantResult =
  | { state: 'found'; college: TenantCollege }
  | { state: 'not_found' }
  | { state: 'error' };

/** proxy.ts le host bata set gareko header (client ko pathayeko value hataieko hunchha). */
export async function currentTenantSlug(): Promise<string | null> {
  const h = await headers();
  return h.get('x-tenant-slug');
}

export async function resolveTenant(slug: string): Promise<TenantResult> {
  const url = `${process.env.NEXT_PUBLIC_API_URL}/tenants/resolve?slug=${encodeURIComponent(slug)}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) return { state: 'not_found' };
    if (!res.ok) {
      console.error(`[tenant] resolve failed: status=${res.status} url=${url}`);
      return { state: 'error' };
    }
    const body = (await res.json()) as ApiSuccess<TenantCollege>;
    return { state: 'found', college: body.data };
  } catch (err) {
    console.error(`[tenant] resolve fetch error url=${url}`, err);
    return { state: 'error' };
  }
}