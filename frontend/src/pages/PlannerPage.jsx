import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarClock, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { useTasks } from '../context/TasksContext';
import { cn, localDateString, taskDay } from '../lib/utils';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '../components/ui/Feedback';
import { Select } from '../components/ui/Form';
import { TaskList } from '../components/tasks/TaskList';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { AgentChat } from '../components/agent/AgentChat';

function AgentPanel({ conversationId, onUpdated }) {
  const { data, loading, error, reload } = useAsync(() => api(`/api/conversations/${conversationId}`), [conversationId]);
  if (loading && !data) return <div className="space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-24" /></div>;
  if (error) return <ErrorState className="m-4" message={error.message} onRetry={reload} />;
  return <AgentChat key={conversationId} conversationId={conversationId} initialMessages={data.conversation.messages} onUpdated={onUpdated} />;
}

function TaskBoard() {
  const { tasks, loading, error, refresh } = useTasks();
  const [filter, setFilter] = useState('upcoming');
  const [adding, setAdding] = useState(false);
  const today = localDateString();
  const shown = useMemo(() => {
    if (filter === 'upcoming') return tasks.filter((t) => taskDay(t.date) >= today || t.status === 'pending');
    if (filter === 'done') return tasks.filter((t) => t.status === 'done');
    return tasks;
  }, [tasks, filter, today]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <CalendarClock className="h-4 w-4 text-brand-600" /> Schedule <span className="text-sm font-normal text-slate-500">({tasks.length})</span>
        </h2>
        <div className="flex gap-2">
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8 w-28 text-xs" aria-label="Filter tasks">
            <option value="upcoming">Upcoming</option>
            <option value="all">All</option>
            <option value="done">Done</option>
          </Select>
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <SkeletonList rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !tasks.length ? (
          <EmptyState icon={CalendarClock} title="No tasks yet" description="Ask the agent to plan your revision — tasks appear here instantly." className="border-none" />
        ) : (
          <TaskList tasks={shown} emptyText="No tasks match this filter." />
        )}
      </div>
      <TaskFormModal open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

export default function PlannerPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const sessions = useAsync(() => api('/api/conversations?kind=agent').then((r) => r.conversations), []);
  const [tab, setTab] = useState('agent'); // mobile tabs
  const [creating, setCreating] = useState(false);
  const autoCreated = useRef(false);

  const newSession = async () => {
    setCreating(true);
    try {
      const { conversation } = await api('/api/conversations', { method: 'POST', body: { kind: 'agent' } });
      sessions.setData((l) => [conversation, ...(l || [])]);
      navigate(`/planner/${conversation.id}`, { replace: !conversationId });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  // open the latest session, or start the first one
  useEffect(() => {
    if (conversationId || sessions.loading || sessions.error || !sessions.data) return;
    if (sessions.data.length) navigate(`/planner/${sessions.data[0].id}`, { replace: true });
    else if (!autoCreated.current) {
      autoCreated.current = true; // StrictMode runs effects twice in dev
      newSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, sessions.loading, sessions.data]);

  return (
    <div className="flex h-[calc(100dvh-7rem)] flex-col lg:h-[calc(100dvh-4rem)]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Study planner</h1>
          <p className="text-sm text-slate-500">Chat with the agent on the left; your schedule on the right stays in sync with the dashboard.</p>
        </div>
        <div className="flex gap-2">
          {sessions.data?.length > 1 && (
            <Select value={conversationId || ''} onChange={(e) => navigate(`/planner/${e.target.value}`)} className="h-9 w-52" aria-label="Agent sessions">
              {sessions.data.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </Select>
          )}
          <Button variant="secondary" onClick={newSession} loading={creating}>
            <Plus className="h-4 w-4" /> New session
          </Button>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 rounded-lg border border-slate-200 bg-white p-0.5 text-sm lg:hidden">
        {['agent', 'schedule'].map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn('rounded-md py-1.5 capitalize', tab === t ? 'bg-brand-600 text-white' : 'text-slate-600')}>
            {t}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section className={cn('min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50', tab === 'agent' ? 'block' : 'hidden lg:block')}>
          {sessions.error ? (
            <ErrorState className="m-4" message={sessions.error.message} onRetry={sessions.reload} />
          ) : conversationId ? (
            <AgentPanel conversationId={conversationId} onUpdated={sessions.reload} />
          ) : (
            <div className="space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-24" /></div>
          )}
        </section>
        <section className={cn('min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white', tab === 'schedule' ? 'block' : 'hidden lg:block')}>
          <TaskBoard />
        </section>
      </div>
    </div>
  );
}
