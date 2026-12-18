import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { Logo } from '../components/layout/Logo';
import { ErrorState, Skeleton } from '../components/ui/Feedback';
import { Button } from '../components/ui/Button';
import { QuizResults, QuizRunner } from '../components/quiz/QuizRunner';

/** Public, no-login page for a quiz the owner chose to share. */
export default function SharedQuizPage() {
  const { shareId } = useParams();
  const { data, loading, error, reload } = useAsync(() => api(`/api/public/quizzes/${shareId}`).then((r) => r.quiz), [shareId]);
  const [result, setResult] = useState(null);
  const [runKey, setRunKey] = useState(0);

  const submit = async (answers) => {
    const answeredOnly = answers.filter((a) => a.selectedIndex !== null);
    if (!answeredOnly.length) throw new Error('Answer at least one question first.');
    setResult(await api(`/api/public/quizzes/${shareId}/check`, { method: 'POST', body: { answers } }));
  };

  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Logo to="/" />
          <Link to="/register"><Button size="sm" variant="soft">Make your own</Button></Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        {loading && !data ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-72 rounded-2xl" />
          </div>
        ) : error ? (
          <ErrorState title="Quiz not available" message={error.status === 404 ? 'This link is invalid or the owner stopped sharing it.' : error.message} onRetry={error.status === 404 ? undefined : reload} />
        ) : (
          <>
            <h1 className="mb-1 text-xl font-bold text-slate-900">{data.title}</h1>
            <p className="mb-6 text-sm text-slate-500">Shared practice quiz · {data.questions.length} questions</p>
            {result ? (
              <QuizResults result={result} onRetake={() => { setResult(null); setRunKey((k) => k + 1); }} />
            ) : (
              <QuizRunner key={runKey} quiz={data} onSubmit={submit} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
