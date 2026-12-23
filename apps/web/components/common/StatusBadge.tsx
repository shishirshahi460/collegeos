const styles: Record<string, string> = {
  active: 'bg-green-50 text-green-700',
  current: 'bg-blue-50 text-blue-700',
  archived: 'bg-slate-100 text-slate-600',
  suspended: 'bg-red-50 text-red-700',
  inactive: 'bg-slate-100 text-slate-600',
  invited: 'bg-amber-50 text-amber-700',
  pending: 'bg-amber-50 text-amber-700',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? 'bg-slate-100 text-slate-600'}`}
    >
      {label ?? status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}