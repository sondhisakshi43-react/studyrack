import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, MessageSquarePlus, MessageSquareText, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../hooks/useAsync';
import { useDocuments } from '../context/DocumentsContext';
import { cn, timeAgo } from '../lib/utils';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '../components/ui/Feedback';
import { DocumentSelect } from '../components/DocumentSelect';
import { ChatSession } from '../components/chat/ChatSession';

function ConversationList({ list, loading, error, reload, activeId, onNew, creating }) {
  const navigate = useNavigate();
  const del = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await api(`/api/conversations/${id}`, { method: 'DELETE' });
      reload();
      if (id === activeId) navigate('/chat');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <Button onClick={onNew} loading={creating} className="mb-4 w-full">
        <MessageSquarePlus className="h-4 w-4" /> New chat
      </Button>
      <div className="flex-1 space-y-1 overflow-y-auto">
        {loading && !list ? (
          [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !list?.length ? (
          <p className="px-2 py-4 text-sm text-slate-500">No conversations yet.</p>
        ) : (
          list.map((c) => (
            <Link
              key={c.id}
              to={`/chat/${c.id}`}
              className={cn('group flex items-center gap-2 rounded-lg px-3 py-2', c.id === activeId ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100')}
            >
              <MessageSquareText className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{c.title}</span>
                <span className="block text-xs text-slate-500">{timeAgo(c.updatedAt)}</span>
              </span>
              <button onClick={(e) => del(e, c.id)} className="rounded p-1 text-slate-400 opacity-0 hover:text-red-600 group-hover:opacity-100 focus:opacity-100" aria-label="Delete conversation">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

function ChatWindow({ conversationId, onUpdated }) {
  const { data, loading, error, reload, setData } = useAsync(() => api(`/api/conversations/${conversationId}`), [conversationId]);
  const [savingScope, setSavingScope] = useState(false);

  const changeScope = async (documentId) => {
    setSavingScope(true);
    try {
      await api(`/api/conversations/${conversationId}`, { method: 'PATCH', body: { documentId } });
      setData((d) => ({ conversation: { ...d.conversation, documentId } }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingScope(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
        <Skeleton className="h-24 w-3/4 rounded-2xl" />
      </div>
    );
  }
  if (error) return <ErrorState title="Couldn't open this conversation" message={error.message} onRetry={reload} />;

  const convo = data.conversation;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <Link to="/chat" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Back to conversations">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-semibold text-slate-900">{convo.title}</h1>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <span className="hidden sm:inline">Scope</span>
          <DocumentSelect value={convo.documentId} onChange={changeScope} disabled={savingScope} className="h-9 w-56 max-w-[60vw]" />
        </label>
      </div>
      <ChatSession
        key={conversationId}
        conversationId={conversationId}
        initialMessages={convo.messages}
        documentId={convo.documentId}
        onUpdated={onUpdated}
      />
    </div>
  );
}

export default function ChatPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const { ready } = useDocuments();
  const convos = useAsync(() => api('/api/conversations?kind=chat').then((r) => r.conversations), []);
  const [creating, setCreating] = useState(false);

  const newChat = async () => {
    setCreating(true);
    try {
      const { conversation } = await api('/api/conversations', { method: 'POST', body: { kind: 'chat', documentId: null } });
      convos.setData((l) => [conversation, ...(l || [])]);
      navigate(`/chat/${conversation.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid h-[calc(100dvh-7rem)] gap-6 lg:h-[calc(100dvh-4rem)] lg:grid-cols-[260px_1fr]">
      <aside className={cn('min-h-0 rounded-xl border border-slate-200 bg-white p-3', conversationId ? 'hidden lg:block' : 'block')}>
        <ConversationList list={convos.data} loading={convos.loading} error={convos.error} reload={convos.reload} activeId={conversationId} onNew={newChat} creating={creating} />
      </aside>
      <section className={cn('min-h-0', conversationId ? 'block' : 'hidden lg:block')}>
        {conversationId ? (
          <ChatWindow key={conversationId} conversationId={conversationId} onUpdated={convos.reload} />
        ) : convos.loading ? (
          <SkeletonList rows={2} />
        ) : (
          <EmptyState
            className="h-full"
            icon={MessageSquareText}
            title="Chat with your documents"
            description={ready.length ? 'Start a new chat. Answers stream in with page-level citations.' : 'Upload a PDF to your library to start chatting.'}
            action={ready.length ? <Button onClick={newChat} loading={creating}>New chat</Button> : <Link to="/library"><Button>Go to library</Button></Link>}
          />
        )}
      </section>
    </div>
  );
}
