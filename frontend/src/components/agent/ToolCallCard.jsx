import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, Loader2, Wrench, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

const LABELS = {
  get_schedule: 'Reading your schedule',
  list_documents: 'Checking your documents',
  get_weak_topics: 'Analysing weak topics',
  set_exam_date: 'Saving exam date',
  create_study_tasks: 'Creating study tasks',
  update_task: 'Updating a task',
  delete_task: 'Deleting a task',
  generate_quiz: 'Generating a quiz',
};

function summary(name, output) {
  if (!output) return null;
  switch (name) {
    case 'get_schedule':
      return `${output.count} task${output.count === 1 ? '' : 's'} found${output.exam?.date ? ` · exam on ${output.exam.date}` : ''}`;
    case 'list_documents':
      return Array.isArray(output) ? `${output.length} document${output.length === 1 ? '' : 's'}` : null;
    case 'get_weak_topics':
      return Array.isArray(output) ? output.filter((t) => t.weak).map((t) => t.topic).join(', ') || 'No weak topics' : output.message;
    case 'create_study_tasks':
      return `${output.created} task${output.created === 1 ? '' : 's'} added to your planner`;
    case 'update_task':
      return output.task ? `"${output.task.title}" → ${output.task.date}, ${output.task.status}` : 'Updated';
    case 'delete_task':
      return 'Task deleted';
    case 'set_exam_date':
      return `${output.examName} on ${output.examDate}`;
    case 'generate_quiz':
      return output.title;
    default:
      return null;
  }
}

/**
 * Tool-call transparency: which tool ran, with what arguments, its live status
 * (streaming tool-call status) and its result or error.
 */
export function ToolCallCard({ part }) {
  const name = part.type.replace(/^tool-/, '');
  const [open, setOpen] = useState(false);
  const running = part.state === 'input-streaming' || part.state === 'input-available';
  const failed = part.state === 'output-error';
  const done = part.state === 'output-available';

  return (
    <div className={cn('rounded-lg border text-sm', failed ? 'border-red-200 bg-red-50' : done ? 'border-emerald-200 bg-emerald-50/50' : 'border-brand-200 bg-brand-50/60')}>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-left" aria-expanded={open}>
        {running ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" />
        ) : failed ? (
          <XCircle className="h-4 w-4 shrink-0 text-red-600" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        )}
        <span className="min-w-0 flex-1">
          <span className="font-medium text-slate-800">{LABELS[name] || name}{running ? '…' : ''}</span>
          <code className="ml-2 rounded bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-600">
            <Wrench className="mr-1 inline h-3 w-3" />
            {name}
          </code>
          {done && summary(name, part.output) && <span className="block text-xs text-slate-600">{summary(name, part.output)}</span>}
          {failed && <span className="block text-xs text-red-700">{part.errorText}</span>}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-black/5 px-3 py-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Arguments</p>
            <pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-900 p-2 text-[11px] text-emerald-200">{JSON.stringify(part.input ?? {}, null, 2)}</pre>
          </div>
          {done && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Result</p>
              <pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-900 p-2 text-[11px] text-sky-200">{JSON.stringify(part.output, null, 2)}</pre>
            </div>
          )}
          {done && name === 'generate_quiz' && part.output?.quizId && (
            <Link to={`/quizzes/${part.output.quizId}`} className="inline-block text-xs font-medium text-brand-600">Open quiz →</Link>
          )}
        </div>
      )}
    </div>
  );
}
