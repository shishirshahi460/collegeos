'use client';

import { formatDate } from '@collegeos/calendar';
import { useTenant } from '@/lib/tenant-context';

/** Shows a stored AD date ("YYYY-MM-DD") the way this college wants: AD, BS or both. */
export function DateText({ value }: { value?: string | null }) {
  const { me } = useTenant();
  if (!value) return <>-</>;
  return <span className="tabular-nums">{formatDate(value, me.college.dateDisplay)}</span>;
}