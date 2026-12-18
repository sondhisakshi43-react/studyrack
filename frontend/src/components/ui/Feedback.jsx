import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './Button';

export const Spinner = ({ className }) => <Loader2 className={cn('h-5 w-5 animate-spin text-brand-600', className)} aria-label="Loading" />;

export const Skeleton = ({ className }) => (
  <div className={cn('relative overflow-hidden rounded-md bg-slate-200/70', className)} aria-hidden>
    <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent" />
  </div>
);

export const SkeletonList = ({ rows = 3, className }) => (
  <div className={cn('space-y-3', className)} role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <Skeleton className="h-10 w-10 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
    ))}
  </div>
);

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center', className)}>
      {Icon && (
        <span className="mb-4 rounded-full bg-brand-50 p-4 text-brand-600">
          <Icon className="h-7 w-7" aria-hidden />
        </span>
      )}
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry, className }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center', className)}>
      <AlertTriangle className="mb-3 h-7 w-7 text-red-500" aria-hidden />
      <h3 className="font-semibold text-red-800">{title}</h3>
      {message && <p className="mt-1 max-w-md text-sm text-red-700">{message}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" /> Try again
        </Button>
      )}
    </div>
  );
}

export function InlineError({ children, className }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn('flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700', className)}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

const badgeTones = {
  slate: 'bg-slate-100 text-slate-700',
  brand: 'bg-brand-50 text-brand-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  blue: 'bg-sky-50 text-sky-700',
};
export const Badge = ({ tone = 'slate', className, children }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', badgeTones[tone], className)}>
    {children}
  </span>
);

export const Progress = ({ value, className, tone = 'brand' }) => (
  <div className={cn('h-2 w-full overflow-hidden rounded-full bg-slate-100', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    <div
      className={cn('h-full rounded-full transition-all', tone === 'brand' ? 'bg-brand-600' : tone === 'green' ? 'bg-emerald-500' : tone === 'red' ? 'bg-red-500' : 'bg-amber-500')}
      style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
    />
  </div>
);
