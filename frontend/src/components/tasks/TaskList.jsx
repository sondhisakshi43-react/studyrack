import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Bot, Check, Clock, Pencil, Trash2 } from 'lucide-react';
import { useTasks } from '../../context/TasksContext';
import { cn, formatDay, localDateString, taskDay } from '../../lib/utils';
import { Badge } from '../ui/Feedback';
import { TaskFormModal } from './TaskFormModal';

const TYPE_TONE = { study: 'brand', revision: 'blue', practice: 'amber', 'mock-test': 'red' };

/** Tasks grouped by day, with inline done-toggle, edit and delete. Used by Dashboard and Planner. */
export function TaskList({ tasks, compact = false, emptyText = 'No tasks yet.' }) {
  const { update, remove } = useTasks();
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(null);
  const today = localDateString();

  const groups = useMemo(() => {
    const map = new Map();
    for (const t of tasks) {
      const d = taskDay(t.date);
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(t);
    }
    return [...map.entries()];
  }, [tasks]);

  const toggle = async (t) => {
    setBusy(t.id);
    try {
      await update(t.id, { status: t.status === 'done' ? 'pending' : 'done' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const del = async (t) => {
    setBusy(t.id);
    try {
      await remove(t.id);
      toast.success('Task deleted');
    } catch (err) {
      toast.error(err.message);
      setBusy(null);
    }
  };

  if (!tasks.length) return <p className="py-6 text-center text-sm text-slate-500">{emptyText}</p>;

  return (
    <>
      <div className="space-y-4">
        {groups.map(([day, list]) => (
          <section key={day}>
            <h3 className={cn('mb-2 text-xs font-semibold uppercase tracking-wide', day === today ? 'text-brand-600' : day < today ? 'text-slate-400' : 'text-slate-500')}>
              {day === today ? 'Today · ' : ''}
              {formatDay(day)}
            </h3>
            <ul className="space-y-2">
              {list.map((t) => (
                <li
                  key={t.id}
                  className={cn(
                    'group flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 transition-opacity',
                    t.status !== 'pending' && 'opacity-60',
                    busy === t.id && 'pointer-events-none opacity-50',
                  )}
                >
                  <button
                    onClick={() => toggle(t)}
                    className={cn(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                      t.status === 'done' ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 hover:border-brand-500',
                    )}
                    aria-label={t.status === 'done' ? 'Mark as pending' : 'Mark as done'}
                  >
                    {t.status === 'done' && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-medium text-slate-900', t.status === 'done' && 'line-through')}>{t.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <Badge tone={TYPE_TONE[t.type]}>{t.type}</Badge>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {t.durationMinutes} min
                      </span>
                      {t.topic && !compact && <span>· {t.topic}</span>}
                      {t.status === 'skipped' && <Badge tone="amber">skipped</Badge>}
                      {t.createdBy === 'agent' && (
                        <span className="inline-flex items-center gap-1 text-brand-600" title="Created by the study-plan agent">
                          <Bot className="h-3 w-3" /> agent
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    <button onClick={() => setEditing(t)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit task">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => del(t)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete task">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <TaskFormModal open={Boolean(editing)} task={editing} onClose={() => setEditing(null)} />
    </>
  );
}
