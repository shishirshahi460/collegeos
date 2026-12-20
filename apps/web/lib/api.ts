import type { ApiError, ApiSuccess } from '@collegeos/shared-types';

const BASE = process.env.NEXT_PUBLIC_API_URL!;

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public body: ApiError,
  ) {
    super(body.message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<ApiSuccess<T>> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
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