import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowUp, BookOpen, RotateCcw, Sparkles, Square } from 'lucide-react';
import { apiUrl, authHeaders } from '../../lib/api';
import { useDocuments } from '../../context/DocumentsContext';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { InlineError, Spinner } from '../ui/Feedback';
import { Markdown } from './Markdown';
import { Citations } from './Citations';

const SUGGESTIONS = [
  'Summarise the most important points for my exam',
  'What are the key dates and numbers I must remember?',
  'Explain the hardest concept in simple terms',
  'Which topics are most likely to be asked in the exam?',
];

function AssistantMessage({ message }) {
  const [highlight, setHighlight] = useState(null);
  const citationsPart = message.parts.find((p) => p.type === 'data-citations');
  const text = message.parts.filter((p) => p.type === 'text').map((p) => p.text).join('');
  const onCite = useCallback((n) => {
    setHighlight(n);
    document.getElementById(`cite-${message.id}-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [message.id]);

  return (
    <div className="flex gap-3">
      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm">
          {text ? <Markdown onCite={onCite}>{text}</Markdown> : <Spinner className="h-4 w-4" />}
          {citationsPart?.data?.found === false && (
            <p className="mt-2 text-xs text-amber-700">No relevant passage was found in your material, so no answer was generated.</p>
          )}
        </div>
        <Citations citations={citationsPart?.data?.citations} highlight={highlight} idPrefix={message.id} />
      </div>
    </div>
  );
}

/**
 * One conversation. History is loaded from MongoDB (initialMessages); only the
 * newest message is sent to the API, which appends it to the stored history.
 */
export function ChatSession({ conversationId, initialMessages, documentId, onUpdated }) {
  const { ready } = useDocuments();
  const [input, setInput] = useState('');
  const [statusText, setStatusText] = useState('');
  const bottomRef = useRef(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: apiUrl('/api/chat'),
        headers: () => authHeaders(),
        prepareSendMessagesRequest: ({ messages, headers }) => ({
          headers,
          body: { conversationId, message: messages.at(-1) },
        }),
      }),
    [conversationId],
  );

  const { messages, sendMessage, status, error, stop, regenerate, clearError } = useChat({
    id: conversationId,
    messages: initialMessages,
    transport,
    onData: (part) => {
      if (part.type === 'data-status') setStatusText(part.data.message);
    },
    onFinish: () => {
      setStatusText('');
      onUpdated?.();
    },
    onError: () => setStatusText(''),
  });

  const busy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  const send = (text) => {
    const t = (text ?? input).trim();
    if (!t || busy) return;
    if (t.length > 4000) return toast.error('Question is too long (max 4000 characters).');
    clearError?.();
    sendMessage({ text: t });
    setInput('');
  };

  const scopeName = documentId ? ready.find((d) => d.id === documentId)?.title : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-6 overflow-y-auto px-1 pb-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <span className="mb-4 rounded-full bg-brand-50 p-4 text-brand-600">
              <BookOpen className="h-7 w-7" aria-hidden />
            </span>
            <h2 className="text-lg font-semibold text-slate-900">Ask your study material</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Answers come only from {scopeName ? <strong>{scopeName}</strong> : 'your uploaded documents'} and cite the page. If it isn&apos;t in your notes, I&apos;ll say so.
            </p>
            {ready.length === 0 ? (
              <Link to="/library" className="mt-5">
                <Button>Upload a PDF first</Button>
              </Link>
            ) : (
              <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-xl border border-slate-200 bg-white p-3 text-left text-sm text-slate-700 shadow-sm hover:border-brand-300 hover:bg-brand-50">
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5 text-sm text-white shadow-sm">
                {m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('')}
              </div>
            </div>
          ) : (
            <AssistantMessage key={m.id} message={m} />
          ),
        )}

        {status === 'submitted' && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner className="h-4 w-4" /> {statusText || 'Searching your notes…'}
          </div>
        )}
        {status === 'streaming' && statusText && !messages.at(-1)?.parts.some((p) => p.type === 'text') && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner className="h-4 w-4" /> {statusText}
          </div>
        )}
        {error && (
          <div className="flex flex-col items-start gap-2">
            <InlineError>{error.message || 'The answer could not be generated.'}</InlineError>
            <Button size="sm" variant="secondary" onClick={() => regenerate()}>
              <RotateCcw className="h-4 w-4" /> Retry
            </Button>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="border-t border-slate-200 bg-slate-50 pt-3"
      >
        <div className={cn('flex items-end gap-2 rounded-2xl border bg-white p-2 shadow-sm', busy ? 'border-slate-200' : 'border-slate-300 focus-within:border-brand-500')}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={ready.length ? 'Ask a question about your notes…' : 'Upload a document to start chatting'}
            disabled={!ready.length}
            className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm focus:outline-none"
            aria-label="Message"
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" onClick={stop} aria-label="Stop generating">
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Send">
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
        <p className="mt-1.5 px-1 text-[11px] text-slate-400">Enter to send · Shift+Enter for a new line · answers are grounded in your documents only</p>
      </form>
    </div>
  );
}
