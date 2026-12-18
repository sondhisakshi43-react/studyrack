import { FileText } from 'lucide-react';
import { cn } from '../../lib/utils';

/** Visible citations: source document + page + the snippet that was retrieved. */
export function Citations({ citations, highlight, idPrefix = 'c', className }) {
  if (!citations?.length) return null;
  return (
    <div className={cn('mt-3 space-y-2', className)}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sources</p>
      <ol className="grid gap-2 sm:grid-cols-2">
        {citations.map((c) => (
          <li
            key={c.n}
            id={`cite-${idPrefix}-${c.n}`}
            className={cn(
              'rounded-lg border bg-white p-2.5 text-xs transition-colors',
              highlight === c.n ? 'border-brand-400 ring-2 ring-brand-100' : 'border-slate-200',
            )}
          >
            <div className="flex items-center gap-1.5 font-medium text-slate-800">
              <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded bg-brand-100 px-1 text-[10px] font-semibold text-brand-700">
                {c.n}
              </span>
              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
              <span className="truncate">{c.documentTitle}</span>
              <span className="ml-auto shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">p. {c.page}</span>
            </div>
            <p className="mt-1.5 line-clamp-3 text-slate-500">{c.snippet}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
