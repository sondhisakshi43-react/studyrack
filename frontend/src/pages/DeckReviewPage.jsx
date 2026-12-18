import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Braces, Check, PartyPopper, RotateCcw, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { cn } from '../lib/utils';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, ErrorState, Progress, Skeleton } from '../components/ui/Feedback';
import { RawJsonModal } from '../components/RawJsonModal';

function FlipCard({ card, flipped, onFlip }) {
  return (
    <button onClick={onFlip} className="perspective block h-72 w-full text-left sm:h-80" aria-label={flipped ? 'Show question' : 'Show answer'}>
      <div className={cn('preserve-3d relative h-full w-full transition-transform duration-500', flipped && 'rotate-y-180')}>
        <div className="backface-hidden absolute inset-0 flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-md">
          <Badge tone="brand" className="self-start">{card.topic}</Badge>
          <p className="flex flex-1 items-center justify-center text-center text-xl font-semibold text-slate-900">{card.front}</p>
          <p className="text-center text-xs text-slate-400">Tap or press Space to reveal</p>
        </div>
        <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col rounded-2xl border border-brand-200 bg-brand-50 p-6 shadow-md">
          <span className="text-xs font-semibold uppercase tracking-wide text-brand-600">Answer</span>
          <p className="flex flex-1 items-center justify-center overflow-y-auto text-center text-lg text-slate-800">{card.back}</p>
        </div>
      </div>
    </button>
  );
}

/** /flashcards/:deckId (one deck) or /flashcards/review (all due cards across decks). */
export default function DeckReviewPage() {
  const { deckId } = useParams();
  const isQueue = !deckId;
  const { data, loading, error, reload } = useAsync(
    () => (isQueue ? api('/api/flashcards/review-queue').then((r) => ({ title: 'Due for review', cards: r.cards })) : api(`/api/flashcards/${deckId}`).then((r) => r.deck)),
    [deckId],
  );
  const [mode, setMode] = useState('due'); // due | all
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [results, setResults] = useState({ known: 0, unknown: 0 });
  const [saving, setSaving] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);

  const queue = useMemo(() => {
    if (!data) return [];
    if (isQueue || mode === 'all') return data.cards;
    const now = Date.now();
    return data.cards.filter((c) => new Date(c.dueAt).getTime() <= now);
  }, [data, mode, isQueue]);

  const card = queue[index];
  const finished = data && index >= queue.length;

  const restart = () => {
    setIndex(0);
    setFlipped(false);
    setResults({ known: 0, unknown: 0 });
  };

  const mark = async (result) => {
    if (!card || saving) return;
    setSaving(true);
    try {
      await api(`/api/flashcards/${card.deckId || deckId}/cards/${card.id}/review`, { method: 'POST', body: { result } });
      setResults((r) => ({ ...r, [result]: r[result] + 1 }));
      setFlipped(false);
      setIndex((i) => i + 1);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
      if (flipped && (e.key === 'ArrowRight' || e.key === 'k')) mark('known');
      if (flipped && (e.key === 'ArrowLeft' || e.key === 'u')) mark('unknown');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    );
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  return (
    <div className="mx-auto max-w-2xl">
      <Link to="/flashcards" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> All decks
      </Link>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">{data.title}</h1>
        <div className="flex gap-2">
          {!isQueue && (
            <>
              <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
                {['due', 'all'].map((m) => (
                  <button key={m} onClick={() => { setMode(m); restart(); }} className={cn('rounded-md px-3 py-1', mode === m ? 'bg-brand-600 text-white' : 'text-slate-600')}>
                    {m === 'due' ? 'Due' : 'All cards'}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="secondary" onClick={() => setRawOpen(true)}>
                <Braces className="h-4 w-4" /> Raw JSON
              </Button>
            </>
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <EmptyState
          icon={PartyPopper}
          title="Nothing due right now"
          description="Cards you know come back after 1, 3, 7, 14 and 30 days. Study all cards anyway?"
          action={!isQueue && <Button onClick={() => { setMode('all'); restart(); }}>Study all cards</Button>}
        />
      ) : finished ? (
        <EmptyState
          icon={PartyPopper}
          title="Session complete!"
          description={`${results.known} known · ${results.unknown} still learning. Unknown cards come back in 10 minutes.`}
          action={
            <Button onClick={() => { restart(); reload(); }}>
              <RotateCcw className="h-4 w-4" /> Review again
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3 text-sm text-slate-500">
            <span>{index + 1} / {queue.length}</span>
            <Progress value={(index / queue.length) * 100} className="flex-1" />
            {card.deckTitle && <Badge>{card.deckTitle}</Badge>}
          </div>
          <FlipCard card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button variant="secondary" size="lg" disabled={!flipped} loading={saving} onClick={() => mark('unknown')} className="border-red-200 text-red-700 hover:bg-red-50">
              <X className="h-4 w-4" /> Still learning
            </Button>
            <Button variant="success" size="lg" disabled={!flipped} loading={saving} onClick={() => mark('known')}>
              <Check className="h-4 w-4" /> I knew it
            </Button>
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">Space = flip · ← still learning · → knew it</p>
        </>
      )}
      {!isQueue && <RawJsonModal open={rawOpen} onClose={() => setRawOpen(false)} path={`/api/flashcards/${deckId}/raw`} />}
    </div>
  );
}
