import { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Badge, InlineError, Progress } from '../ui/Feedback';

const LETTERS = ['A', 'B', 'C', 'D'];

export function QuizResults({ result, onRetake }) {
  const pass = result.percentage >= 70;
  return (
    <div>
      <div className={cn('mb-6 rounded-2xl p-6 text-center', pass ? 'bg-emerald-50' : 'bg-amber-50')}>
        <p className={cn('text-4xl font-bold', pass ? 'text-emerald-700' : 'text-amber-700')}>{result.percentage}%</p>
        <p className="mt-1 text-sm text-slate-600">
          {result.score} of {result.total} correct · {pass ? 'Great work!' : 'Review the explanations below, then try again.'}
        </p>
        {onRetake && (
          <Button variant="secondary" size="sm" className="mt-4" onClick={onRetake}>
            <RotateCcw className="h-4 w-4" /> Retake quiz
          </Button>
        )}
      </div>
      <ol className="space-y-4">
        {result.results.map((r, i) => (
          <li key={r.questionId} className={cn('rounded-xl border bg-white p-4', r.correct ? 'border-emerald-200' : 'border-red-200')}>
            <div className="flex items-start gap-2">
              {r.correct ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {i + 1}. {r.question}
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {r.options.map((o, j) => (
                    <li
                      key={j}
                      className={cn(
                        'rounded-md px-2 py-1',
                        j === r.correctIndex && 'bg-emerald-50 font-medium text-emerald-800',
                        j === r.selectedIndex && j !== r.correctIndex && 'bg-red-50 text-red-700 line-through',
                      )}
                    >
                      {LETTERS[j]}. {o}
                      {j === r.selectedIndex && <span className="ml-2 text-xs">(your answer)</span>}
                    </li>
                  ))}
                </ul>
                {r.selectedIndex === null && <p className="mt-1 text-xs text-amber-700">Not answered</p>}
                <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  <span className="font-semibold">Explanation: </span>
                  {r.explanation}
                </p>
                {r.topic && <Badge className="mt-2">{r.topic}</Badge>}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One-question-at-a-time attempt flow. Correct answers are only known after submit (server-side scoring). */
export function QuizRunner({ quiz, onSubmit }) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const q = quiz.questions[index];
  const answered = Object.keys(answers).length;
  const last = index === quiz.questions.length - 1;

  const submit = async () => {
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(quiz.questions.map((x) => ({ questionId: x.id, selectedIndex: answers[x.id] ?? null })));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 text-sm text-slate-500">
        <span>Question {index + 1} of {quiz.questions.length}</span>
        <Progress value={(answered / quiz.questions.length) * 100} className="flex-1" />
        <span>{answered} answered</span>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-3 flex gap-2">
          {q.topic && <Badge tone="brand">{q.topic}</Badge>}
          {q.difficulty && <Badge>{q.difficulty}</Badge>}
        </div>
        <h2 className="text-lg font-semibold text-slate-900">{q.question}</h2>
        <div className="mt-5 space-y-2" role="radiogroup" aria-label="Options">
          {q.options.map((o, j) => {
            const selected = answers[q.id] === j;
            return (
              <button
                key={j}
                role="radio"
                aria-checked={selected}
                onClick={() => setAnswers((a) => ({ ...a, [q.id]: j }))}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors',
                  selected ? 'border-brand-500 bg-brand-50 text-brand-900' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50',
                )}
              >
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold', selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 text-slate-500')}>
                  {LETTERS[j]}
                </span>
                <span className="pt-0.5">{o}</span>
              </button>
            );
          })}
        </div>
      </div>

      <InlineError className="mt-4">{error}</InlineError>
      <div className="mt-5 flex items-center justify-between gap-3">
        <Button variant="secondary" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          <ChevronLeft className="h-4 w-4" /> Previous
        </Button>
        {last ? (
          <Button onClick={submit} loading={submitting}>
            Submit {answered < quiz.questions.length ? `(${quiz.questions.length - answered} unanswered)` : ''}
          </Button>
        ) : (
          <Button onClick={() => setIndex((i) => i + 1)}>
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-1.5">
        {quiz.questions.map((x, i) => (
          <button
            key={x.id}
            onClick={() => setIndex(i)}
            className={cn('h-8 w-8 rounded-lg text-xs font-medium', i === index ? 'bg-brand-600 text-white' : answers[x.id] !== undefined ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500')}
            aria-label={`Go to question ${i + 1}`}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
