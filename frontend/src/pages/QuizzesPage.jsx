import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { History, ListChecks, Sparkles, Trash2, TrendingDown } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { cn, formatDateTime, timeAgo } from '../lib/utils';
import { Card, CardBody, CardHeader, PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, ErrorState, Progress, Skeleton, SkeletonList } from '../components/ui/Feedback';
import { ConfirmModal } from '../components/ui/Modal';
import { GenerateForm } from '../components/GenerateForm';

export default function QuizzesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const quizzes = useAsync(() => api('/api/quizzes').then((r) => r.quizzes), []);
  const attempts = useAsync(() => api('/api/quizzes/attempts').then((r) => r.attempts), []);
  const weak = useAsync(() => api('/api/quizzes/weak-topics').then((r) => r.topics), []);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const generate = async (body) => {
    setGenerating(true);
    setGenError('');
    try {
      const { quiz } = await api('/api/quizzes/generate', { method: 'POST', body });
      toast.success(`Quiz ready: ${quiz.questionCount} questions`);
      navigate(`/quizzes/${quiz.id}`);
    } catch (err) {
      setGenError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const del = async () => {
    try {
      await api(`/api/quizzes/${toDelete.id}`, { method: 'DELETE' });
      quizzes.setData((l) => l.filter((q) => q.id !== toDelete.id));
      attempts.reload();
      weak.reload();
      setToDelete(null);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <PageHeader title="Quizzes" description="MCQ mock tests generated from your material, with explanations and weak-topic tracking." />

      <Card className="mb-8">
        <CardHeader icon={Sparkles} title="Generate a mock test" description="At least 5 questions · 4 options each · explanation cites the page" />
        <CardBody>
          <GenerateForm kind="quiz" initialDocumentId={location.state?.documentId} onGenerate={generate} loading={generating} error={genError} />
          {generating && <p className="mt-4 text-sm text-slate-500" aria-live="polite">Writing questions and explanations from your notes… (10–20 s)</p>}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-slate-700">Your quizzes</h2>
          {quizzes.loading && !quizzes.data ? (
            <SkeletonList rows={3} />
          ) : quizzes.error ? (
            <ErrorState message={quizzes.error.message} onRetry={quizzes.reload} />
          ) : !quizzes.data.length ? (
            <EmptyState icon={ListChecks} title="No quizzes yet" description="Generate a mock test above — or ask the study-plan agent to make one." />
          ) : (
            <ul className="space-y-3">
              {quizzes.data.map((q) => (
                <li key={q.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <Link to={`/quizzes/${q.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-700">{q.title}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{q.questionCount} questions</span>
                      <span>· {q.attempts} attempt{q.attempts === 1 ? '' : 's'}</span>
                      <span>· {timeAgo(q.createdAt)}</span>
                      {q.shareId && <Badge tone="blue">shared</Badge>}
                    </div>
                  </div>
                  {q.bestPercentage !== null && (
                    <span className={cn('rounded-md px-2 py-1 text-sm font-semibold', q.bestPercentage >= 70 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')} title="Best score">
                      {q.bestPercentage}%
                    </span>
                  )}
                  <Link to={`/quizzes/${q.id}`}><Button size="sm" variant="soft">{q.attempts ? 'Retake' : 'Start'}</Button></Link>
                  <button onClick={() => setToDelete(q)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete quiz">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader icon={TrendingDown} title="Weak topics" description="Below 70% accuracy = weak" />
            <CardBody>
              {weak.loading && !weak.data ? (
                <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>
              ) : weak.error ? (
                <ErrorState message={weak.error.message} onRetry={weak.reload} />
              ) : !weak.data.length ? (
                <p className="text-sm text-slate-500">Finish a quiz to see your per-topic accuracy.</p>
              ) : (
                <ul className="space-y-3">
                  {weak.data.map((t) => (
                    <li key={t.topic}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-medium text-slate-700">{t.topic}</span>
                        <span className={t.weak ? 'text-red-600' : 'text-emerald-600'}>{t.correct}/{t.attempted} · {t.accuracy}%</span>
                      </div>
                      <Progress value={t.accuracy} tone={t.weak ? 'red' : 'green'} />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader icon={History} title="Attempt history" />
            <CardBody className="p-0">
              {attempts.loading && !attempts.data ? (
                <div className="space-y-2 p-5">{[1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
              ) : attempts.error ? (
                <ErrorState className="m-4" message={attempts.error.message} onRetry={attempts.reload} />
              ) : !attempts.data.length ? (
                <p className="p-5 text-sm text-slate-500">No attempts yet.</p>
              ) : (
                <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {attempts.data.map((a) => (
                    <li key={a.id}>
                      <Link to={a.quizId ? `/quizzes/${a.quizId}?attempt=${a.id}` : '#'} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">{a.quizTitle}</p>
                          <p className="text-xs text-slate-500">{formatDateTime(a.createdAt)}</p>
                        </div>
                        <span className="text-sm font-semibold text-slate-700">{a.score}/{a.total}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmModal open={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={del} title="Delete quiz?" message={`"${toDelete?.title}" and all its attempts will be deleted.`} />
    </>
  );
}
