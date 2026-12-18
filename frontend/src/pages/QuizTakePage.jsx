import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Braces, Link2, Link2Off } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { Button } from '../components/ui/Button';
import { ErrorState, Skeleton } from '../components/ui/Feedback';
import { RawJsonModal } from '../components/RawJsonModal';
import { QuizResults, QuizRunner } from '../components/quiz/QuizRunner';

export default function QuizTakePage() {
  const { quizId } = useParams();
  const [params, setParams] = useSearchParams();
  const attemptId = params.get('attempt');
  const { data, loading, error, reload, setData } = useAsync(() => api(`/api/quizzes/${quizId}`).then((r) => r.quiz), [quizId]);
  const [result, setResult] = useState(null);
  const [runKey, setRunKey] = useState(0);
  const [rawOpen, setRawOpen] = useState(false);
  const [sharing, setSharing] = useState(false);

  // opening a past attempt from history
  useEffect(() => {
    if (!attemptId) return;
    api(`/api/quizzes/${quizId}/attempts/${attemptId}`)
      .then(setResult)
      .catch((err) => toast.error(err.message));
  }, [quizId, attemptId]);

  const submit = async (answers) => {
    const r = await api(`/api/quizzes/${quizId}/attempts`, { method: 'POST', body: { answers } });
    setResult(r);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const retake = () => {
    setResult(null);
    setParams({});
    setRunKey((k) => k + 1);
  };

  const shareUrl = data?.shareId ? `${window.location.origin}/share/${data.shareId}` : null;

  const toggleShare = async () => {
    setSharing(true);
    try {
      if (data.shareId) {
        await api(`/api/quizzes/${quizId}/share`, { method: 'DELETE' });
        setData((d) => ({ ...d, shareId: null }));
        toast.success('Public link disabled');
      } else {
        const { shareId } = await api(`/api/quizzes/${quizId}/share`, { method: 'POST' });
        setData((d) => ({ ...d, shareId }));
        const url = `${window.location.origin}/share/${shareId}`;
        await navigator.clipboard?.writeText(url).catch(() => {});
        toast.success('Public link copied to clipboard');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSharing(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  if (error) return <ErrorState title="Couldn't load this quiz" message={error.message} onRetry={reload} />;

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/quizzes" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> All quizzes
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{data.title}</h1>
          <p className="text-sm text-slate-500">{data.questions.length} questions{data.topic ? ` · ${data.topic}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setRawOpen(true)}>
            <Braces className="h-4 w-4" /> Raw JSON
          </Button>
          <Button size="sm" variant={data.shareId ? 'soft' : 'secondary'} onClick={toggleShare} loading={sharing}>
            {data.shareId ? <Link2Off className="h-4 w-4" /> : <Link2 className="h-4 w-4" />} {data.shareId ? 'Unshare' : 'Share'}
          </Button>
        </div>
      </div>
      {shareUrl && (
        <p className="mb-6 break-all rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
          Public link (answers are checked server-side, attempts are not saved): <a href={shareUrl} className="font-medium underline">{shareUrl}</a>
        </p>
      )}

      {result ? <QuizResults result={result} onRetake={retake} /> : <QuizRunner key={runKey} quiz={data} onSubmit={submit} />}
      <RawJsonModal open={rawOpen} onClose={() => setRawOpen(false)} path={`/api/quizzes/${quizId}/raw`} title="Raw quiz output (includes answers)" />
    </div>
  );
}
