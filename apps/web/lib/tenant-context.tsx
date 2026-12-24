'use client';

import type { DateDisplay } from '@collegeos/calendar';
import { createContext, useContext } from 'react';

export interface TenantMe {
  college: { id: string; name: string; subdomain: string; dateDisplay: DateDisplay };
  roles: { id: string; key?: string; name: string }[];
  permissions: string[];
}

interface TenantValue {
  me: TenantMe;
  can: (permission: string) => boolean;
}

const TenantContext = createContext<TenantValue | null>(null);

export const TenantProvider = TenantContext.Provider;

export function useTenant(): TenantValue {
  const value = useContext(TenantContext);
  if (!value) throw new Error('useTenant must be used inside the college workspace');
  return value;
}