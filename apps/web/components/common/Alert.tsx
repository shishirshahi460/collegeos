import type { ReactNode } from 'react';

type Variant = 'error' | 'success' | 'info';

const styles: Record<Variant, string> = {
  error: 'border-red-200 bg-red-50 text-red-700',
  success: 'border-green-200 bg-green-50 text-green-700',
  info: 'border-sky-200 bg-sky-50 text-sky-700',
};

export function Alert({ variant = 'error', children }: { variant?: Variant; children: ReactNode }) {
  return (
    <div role="alert" className={`rounded-lg border px-3 py-2 text-sm ${styles[variant]}`}>
      {children}
    </div>
  );
}