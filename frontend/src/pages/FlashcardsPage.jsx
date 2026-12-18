import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Brain, Layers, Repeat, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { timeAgo } from '../lib/utils';
import { Card, CardBody, CardHeader, PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import { ConfirmModal } from '../components/ui/Modal';
import { GenerateForm } from '../components/GenerateForm';

export default function FlashcardsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: decks, loading, error, reload, setData } = useAsync(() => api('/api/flashcards').then((r) => r.decks), []);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const totalDue = (decks || []).reduce((s, d) => s + d.counts.due, 0);

  const generate = async (body) => {
    setGenerating(true);
    setGenError('');
    try {
      const { deck } = await api('/api/flashcards/generate', { method: 'POST', body });
      toast.success(`Created "${deck.title}" with ${deck.cardCount} cards`);
      navigate(`/flashcards/${deck.id}`);
    } catch (err) {
      setGenError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const del = async () => {
    try {
      await api(`/api/flashcards/${toDelete.id}`, { method: 'DELETE' });
      setData((l) => l.filter((d) => d.id !== toDelete.id));
      setToDelete(null);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <PageHeader
        title="Flashcards"
        description="AI-generated revision cards with spaced repetition (Leitner boxes: 1 → 3 → 7 → 14 → 30 days)."
        action={
          <Link to="/flashcards/review">
            <Button variant={totalDue ? 'primary' : 'secondary'} disabled={!totalDue}>
              <Repeat className="h-4 w-4" /> Review due cards {totalDue ? `(${totalDue})` : ''}
            </Button>
          </Link>
        }
      />

      <Card className="mb-8">
        <CardHeader icon={Brain} title="Generate a deck" description="Structured output validated with Zod before it is saved." />
        <CardBody>
          <GenerateForm kind="flashcards" initialDocumentId={location.state?.documentId} onGenerate={generate} loading={generating} error={genError} />
          {generating && (
            <div className="mt-4 grid gap-3 sm:grid-cols-3" aria-live="polite">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
              <p className="text-sm text-slate-500 sm:col-span-3">Reading your notes and writing cards…</p>
            </div>
          )}
        </CardBody>
      </Card>

      <h2 className="mb-3 text-sm font-semibold text-slate-700">Your decks</h2>
      {loading && !decks ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div>
      ) : error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : !decks.length ? (
        <EmptyState icon={Layers} title="No decks yet" description="Generate your first deck from a document or a topic above." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((d) => (
            <Card key={d.id} className="flex flex-col p-4 transition hover:border-brand-200 hover:shadow">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/flashcards/${d.id}`} className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900 hover:text-brand-700">{d.title}</h3>
                  <p className="text-xs text-slate-500">{d.cardCount} cards · {timeAgo(d.createdAt)}</p>
                </Link>
                <button onClick={() => setToDelete(d)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete deck">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone="green">{d.counts.known} known</Badge>
                <Badge tone="red">{d.counts.unknown} learning</Badge>
                <Badge>{d.counts.new} new</Badge>
                {d.counts.due > 0 && <Badge tone="amber">{d.counts.due} due</Badge>}
              </div>
              <Link to={`/flashcards/${d.id}`} className="mt-4">
                <Button variant="soft" size="sm" className="w-full">Study deck</Button>
              </Link>
            </Card>
          ))}
        </div>
      )}

      <ConfirmModal open={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={del} title="Delete deck?" message={`"${toDelete?.title}" and its review progress will be deleted.`} />
    </>
  );
}
