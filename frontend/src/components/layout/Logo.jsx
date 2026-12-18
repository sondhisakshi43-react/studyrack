import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

export function Logo({ className, to = '/dashboard' }) {
  return (
    <Link to={to} className={cn('flex items-center gap-2.5', className)}>
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-slate-900">StudyRack</span>
        <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">Exam Prep Companion</span>
      </span>
    </Link>
  );
}
