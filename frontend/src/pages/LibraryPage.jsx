import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, FileText, Layers, ListChecks, Loader2, MessageSquareText, Pencil, Trash2, UploadCloud } from 'lucide-react';
import { MAX_UPLOAD_MB, useDocuments } from '../context/DocumentsContext';
import { api } from '../lib/api';
import { cn, formatBytes, timeAgo } from '../lib/utils';
import { PageHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, ErrorState, Progress, SkeletonList } from '../components/ui/Feedback';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { Field, Input } from '../components/ui/Form';

function Dropzone() {
  const { upload } = useDocuments();
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null);

  const handle = async (file) => {
    if (!file) return;
    setProgress(0);
    try {
      await upload(file, setProgress);
      toast.success(`Uploaded "${file.name}" — processing now`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        handle(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
        drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white',
      )}
    >
      <UploadCloud className="mb-3 h-10 w-10 text-brand-500" aria-hidden />
      <p className="font-medium text-slate-900">Drop a PDF here, or browse</p>
      <p className="mt-1 text-sm text-slate-500">Syllabus, notes, previous-year papers · PDF only · max {MAX_UPLOAD_MB} MB · text-based (not scanned)</p>
      {progress === null ? (
        <Button className="mt-4" onClick={() => inputRef.current?.click()}>
          Choose PDF
        </Button>
      ) : (
        <div className="mt-4 w-full max-w-xs">
          <Progress value={progress} />
          <p className="mt-1 text-xs text-slate-500">{progress < 100 ? `Uploading… ${progress}%` : 'Extracting text…'}</p>
        </div>
      )}
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
    </div>
  );
}

const STATUS = {
  ready: { tone: 'green', icon: CheckCircle2, label: 'Ready' },
  processing: { tone: 'amber', icon: Loader2, label: 'Processing' },
  failed: { tone: 'red', icon: AlertCircle, label: 'Failed' },
};

export default function LibraryPage() {
  const { documents, loading, error, refresh, remove, rename } = useDocuments();
  const navigate = useNavigate();
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [title, setTitle] = useState('');

  const chatWith = async (doc) => {
    try {
      const { conversation } = await api('/api/conversations', { method: 'POST', body: { kind: 'chat', documentId: doc.id } });
      navigate(`/chat/${conversation.id}`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await remove(toDelete.id);
      toast.success('Document deleted');
      setToDelete(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const saveRename = async () => {
    try {
      await rename(renaming.id, title);
      setRenaming(null);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <PageHeader title="Library" description="Your study material. Each PDF is split into chunks, embedded and searchable only by you." />
      <Dropzone />

      <div className="mt-8">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Documents ({documents.length})</h2>
        {loading ? (
          <SkeletonList rows={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !documents.length ? (
          <EmptyState icon={FileText} title="Your library is empty" description="Upload your first PDF above — answers, flashcards and quizzes are generated from it." />
        ) : (
          <ul className="space-y-3">
            {documents.map((d) => {
              const s = STATUS[d.status];
              return (
                <li key={d.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="rounded-lg bg-red-50 p-2.5 text-red-500">
                      <FileText className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{d.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <Badge tone={s.tone}>
                          <s.icon className={cn('h-3 w-3', d.status === 'processing' && 'animate-spin')} /> {s.label}
                        </Badge>
                        <span>{d.pageCount} pages</span>
                        {d.chunkCount > 0 && <span>· {d.chunkCount} chunks</span>}
                        <span>· {formatBytes(d.sizeBytes)}</span>
                        <span>· {timeAgo(d.createdAt)}</span>
                      </div>
                      {d.status === 'failed' && <p className="mt-1 text-xs text-red-600">{d.error}</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="soft" disabled={d.status !== 'ready'} onClick={() => chatWith(d)}>
                      <MessageSquareText className="h-4 w-4" /> Chat
                    </Button>
                    <Button size="sm" variant="secondary" disabled={d.status !== 'ready'} onClick={() => navigate('/flashcards', { state: { documentId: d.id } })}>
                      <Layers className="h-4 w-4" /> Cards
                    </Button>
                    <Button size="sm" variant="secondary" disabled={d.status !== 'ready'} onClick={() => navigate('/quizzes', { state: { documentId: d.id } })}>
                      <ListChecks className="h-4 w-4" /> Quiz
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Rename" onClick={() => { setRenaming(d); setTitle(d.title); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" className="hover:text-red-600" onClick={() => setToDelete(d)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmModal
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete document?"
        message={`"${toDelete?.title}" and its embeddings will be permanently removed. Flashcards and quizzes already generated from it are kept.`}
      />
      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename document"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenaming(null)}>Cancel</Button>
            <Button onClick={saveRename} disabled={!title.trim()}>Save</Button>
          </>
        }
      >
        <Field label="Title">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      </Modal>
    </>
  );
}
