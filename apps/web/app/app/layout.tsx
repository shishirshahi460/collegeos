import type { ReactNode } from 'react';
import { CollegeShell } from '@/components/layout/CollegeShell';

export default function CollegeLayout({ children }: { children: ReactNode }) {
  return <CollegeShell>{children}</CollegeShell>;
}