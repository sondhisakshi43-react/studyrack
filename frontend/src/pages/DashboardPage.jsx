import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CalendarClock, FileText, Layers, ListChecks, MessageSquareText, Plus, Target, TrendingDown, Trophy, Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTasks } from '../context/TasksContext';
import { useAsync } from '../hooks/useAsync';
import { api } from '../lib/api';
import { cn, daysUntil, formatDay, localDateString, taskDay, timeAgo } from '../lib/utils';
import { Card, CardBody, CardHeader, PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Progress, Skeleton, SkeletonList } from '../components/ui/Feedback';
import { Field, Input } from '../components/ui/Form';
import { Modal } from '../components/ui/Modal';
import { TaskList } from '../components/tasks/TaskList';
import { TaskFormModal } from '../components/tasks/TaskFormModal';

function ExamModal({ open, onClose }) {
  const { user, updateProfile } = useAuth();
  const [examName, setExamName] = useState(user?.examName || '');
  const [examDate, setExamDate] = useState(taskDay(user?.examDate) || '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await updateProfile({ examName, examDate: examDate || null });
      toast.success('Exam details saved');
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your exam"
      description="Used for the countdown and by the study-plan agent."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Exam name">{(id) => <Input id={id} value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="UPSC Prelims 2027" />}</Field>
        <Field label="Exam date">{(id) => <Input id={id} type="date" min={localDateString()} value={examDate} onChange={(e) => setExamDate(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}

function Stat({ icon: Icon, label, value, to, tone = 'brand' }) {
  return (
    <Link to={to} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-200 hover:shadow">
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-500">{label}</span>
        <Icon className={cn('h-4 w-4', tone === 'amber' ? 'text-amber-500' : 'text-brand-500')} aria-hidden />
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
    </Link>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { tasks, loading: tasksLoading, error: tasksError, refresh: refreshTasks } = useTasks();
  const { data, loading, error, reload } = useAsync(() => api('/api/dashboard'), [user?.examDate]);
  const [examOpen, setExamOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const examDay = taskDay(user?.examDate);
  const countdown = daysUntil(examDay);
  const today = localDateString();
  const upcoming = useMemo(() => tasks.filter((t) => taskDay(t.date) >= today).slice(0, 8), [tasks, today]);
  const overdue = useMemo(() => tasks.filter((t) => t.status === 'pending' && taskDay(t.date) < today), [tasks, today]);
  const done = tasks.filter((t) => t.status === 'done').length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <>
      <PageHeader
        title={`Hi ${user?.name?.split(' ')[0] || 'there'} 👋`}
        description="Here's where your preparation stands today."
        action={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add task
            </Button>
            <Link to="/planner">
              <Button>
                <CalendarClock className="h-4 w-4" /> Plan with AI
              </Button>
            </Link>
          </>
        }
      />

      {/* countdown */}
      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-4 bg-gradient-to-r from-brand-600 to-indigo-500 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
          {examDay ? (
            <div className="flex items-center gap-4">
              <div className="rounded-xl bg-white/15 px-4 py-2 text-center">
                <p className="text-3xl font-bold leading-none">{countdown >= 0 ? countdown : 0}</p>
                <p className="mt-1 text-[11px] uppercase tracking-wide text-brand-100">days left</p>
              </div>
              <div>
                <p className="text-lg font-semibold">{user.examName || 'Your exam'}</p>
                <p className="text-sm text-brand-100">
                  {countdown < 0 ? 'Exam date has passed — set your next exam.' : `on ${formatDay(examDay, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Target className="h-8 w-8 text-brand-100" />
              <div>
                <p className="font-semibold">Set your exam date</p>
                <p className="text-sm text-brand-100">Get a countdown and let the agent plan revision up to exam day.</p>
              </div>
            </div>
          )}
          <div className="flex items-center gap-4">
            <div className="w-40">
              <p className="mb-1 text-xs text-brand-100">Plan progress · {progress}%</p>
              <div className="h-2 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-white" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setExamOpen(true)}>
              {examDay ? 'Edit' : 'Set exam'}
            </Button>
          </div>
        </div>
      </Card>

      {/* stats */}
      {error ? (
        <ErrorState className="mb-6" message={error.message} onRetry={reload} />
      ) : (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {loading && !data
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[88px] rounded-xl" />)
            : (
              <>
                <Stat icon={FileText} label="Documents" value={data.counts.documents} to="/library" />
                <Stat icon={Layers} label="Cards due" value={data.counts.dueCards} to="/flashcards/review" tone={data.counts.dueCards ? 'amber' : 'brand'} />
                <Stat icon={ListChecks} label="Quizzes" value={data.counts.quizzes} to="/quizzes" />
                <Stat icon={MessageSquareText} label="Chats" value={data.counts.conversations} to="/chat" />
              </>
            )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={CalendarClock}
            title="Upcoming study tasks"
            description={overdue.length ? `${overdue.length} overdue task${overdue.length > 1 ? 's' : ''} — reschedule or mark done.` : 'Edits here sync with the study-plan agent.'}
            action={<Link to="/planner" className="text-sm font-medium text-brand-600 hover:text-brand-700">Open planner</Link>}
          />
          <CardBody>
            {tasksLoading ? (
              <SkeletonList rows={3} />
            ) : tasksError ? (
              <ErrorState message={tasksError} onRetry={refreshTasks} />
            ) : !tasks.length ? (
              <EmptyState
                icon={CalendarClock}
                title="No study plan yet"
                description='Ask the agent: "I have 10 days before my exam, plan my revision".'
                action={<Link to="/planner"><Button>Plan my revision</Button></Link>}
              />
            ) : (
              <TaskList tasks={[...overdue, ...upcoming]} emptyText="Nothing scheduled from today onwards." />
            )}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader icon={TrendingDown} title="Weak topics" description="From your quiz answers" />
            <CardBody>
              {loading && !data ? (
                <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>
              ) : !data?.weakTopics.length ? (
                <p className="text-sm text-slate-500">Take a quiz to discover which topics need more revision.</p>
              ) : (
                <ul className="space-y-3">
                  {data.weakTopics.map((t) => (
                    <li key={t.topic}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-medium text-slate-700">{t.topic}</span>
                        <span className={t.weak ? 'text-red-600' : 'text-emerald-600'}>{t.accuracy}%</span>
                      </div>
                      <Progress value={t.accuracy} tone={t.weak ? 'red' : 'green'} />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader icon={Trophy} title="Recent quiz results" />
            <CardBody>
              {loading && !data ? (
                <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
              ) : !data?.recentAttempts.length ? (
                <div className="text-sm text-slate-500">
                  No attempts yet.{' '}
                  {data?.counts.documents ? (
                    <Link to="/quizzes" className="font-medium text-brand-600">Generate a quiz</Link>
                  ) : (
                    <Link to="/library" className="inline-flex items-center gap-1 font-medium text-brand-600"><Upload className="h-3.5 w-3.5" /> Upload notes first</Link>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recentAttempts.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">{a.quizTitle}</p>
                        <p className="text-xs text-slate-500">{timeAgo(a.createdAt)}</p>
                      </div>
                      <span className={cn('rounded-md px-2 py-1 text-sm font-semibold', a.percentage >= 70 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
                        {a.percentage}%
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <ExamModal key={String(examOpen)} open={examOpen} onClose={() => setExamOpen(false)} />
      <TaskFormModal open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
