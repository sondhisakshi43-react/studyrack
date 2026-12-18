import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useDocuments } from '../context/DocumentsContext';
import { Button } from './ui/Button';
import { Field, Input, Select } from './ui/Form';
import { InlineError } from './ui/Feedback';
import { DocumentSelect } from './DocumentSelect';

/**
 * Shared "generate from a document or a topic" form for flashcards and quizzes.
 * Topic -> retrieval picks only relevant chunks; document only -> whole-document sample.
 */
export function GenerateForm({ kind, initialDocumentId, onGenerate, loading, error }) {
  const { ready } = useDocuments();
  const isQuiz = kind === 'quiz';
  const [documentId, setDocumentId] = useState(initialDocumentId || null);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(isQuiz ? 5 : 10);
  const [difficulty, setDifficulty] = useState('medium');
  const [localError, setLocalError] = useState('');

  if (!ready.length) {
    return (
      <p className="text-sm text-slate-500">
        You need at least one processed document.{' '}
        <Link to="/library" className="font-medium text-brand-600">Upload a PDF</Link>
      </p>
    );
  }

  const submit = (e) => {
    e.preventDefault();
    if (!documentId && !topic.trim()) return setLocalError('Choose a document, enter a topic, or both.');
    setLocalError('');
    onGenerate({ documentId, topic: topic.trim(), count: Number(count), ...(isQuiz ? { difficulty } : {}) });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
      <Field label="Document" className="lg:col-span-4">
        {(id) => <DocumentSelect id={id} value={documentId} onChange={setDocumentId} allLabel="All documents (use topic)" />}
      </Field>
      <Field label="Topic (optional)" className="lg:col-span-4">
        {(id) => <Input id={id} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Fundamental Rights" maxLength={120} />}
      </Field>
      <Field label={isQuiz ? 'Questions' : 'Cards'} className={isQuiz ? 'lg:col-span-1' : 'lg:col-span-2'}>
        {(id) => (
          <Select id={id} value={count} onChange={(e) => setCount(e.target.value)}>
            {(isQuiz ? [5, 8, 10, 15] : [5, 10, 15, 20, 30]).map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        )}
      </Field>
      {isQuiz && (
        <Field label="Difficulty" className="lg:col-span-1">
          {(id) => (
            <Select id={id} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
          )}
        </Field>
      )}
      <Button type="submit" loading={loading} className="lg:col-span-2">
        <Sparkles className="h-4 w-4" /> Generate
      </Button>
      <InlineError className="sm:col-span-2 lg:col-span-12">{localError || error}</InlineError>
    </form>
  );
}
