import { useEffect, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { ArrowUp, Bot, RotateCcw, Square } from 'lucide-react';
import { apiUrl, authHeaders } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useTasks } from '../../context/TasksContext';
import { localDateString } from '../../lib/utils';
import { Button } from '../ui/Button';
import { InlineError, Spinner } from '../ui/Feedback';
import { Markdown } from '../chat/Markdown';
import { ToolCallCard } from './ToolCallCard';

const MUTATING = new Set(['create_study_tasks', 'update_task', 'delete_task', 'set_exam_date']);

const SUGGESTIONS = [
  'I have 10 days before my exam, plan my revision',
  'Plan this week: 2 hours a day, focus on my weak topics',
  'Move all of tomorrow’s tasks to the day after',
  'Make me a 5-question quiz on my weakest topic',
];

export function AgentChat({ conversationId, initialMessages, onUpdated }) {
  const { refresh: refreshTasks } = useTasks();
  const { refreshUser } = useAuth();
  const [input, setInput] = useState('');
  const bottomRef = useRef(null);
  const syncedCalls = useRef(new Set());

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: apiUrl('/api/agent'),
        headers: () => authHeaders(),
        prepareSendMessagesRequest: ({ messages, headers }) => ({
          headers,
          body: { conversationId, message: messages.at(-1), today: localDateString() },
        }),
      }),
    [conversationId],
  );

  const { messages, sendMessage, status, error, stop, regenerate, clearError } = useChat({
    id: conversationId,
    messages: initialMessages,
    transport,
    onFinish: () => {
      refreshTasks();
      onUpdated?.();
    },
  });

  // Live sync: as soon as a schedule-changing tool succeeds, refresh the task board.
  useEffect(() => {
    for (const m of messages) {
      for (const p of m.parts) {
        if (!p.type?.startsWith('tool-') || p.state !== 'output-available') continue;
        if (syncedCalls.current.has(p.toolCallId)) continue;
        syncedCalls.current.add(p.toolCallId);
        const name = p.type.slice(5);
        if (MUTATING.has(name) && status !== 'ready') {
          refreshTasks();
          if (name === 'set_exam_date') refreshUser();
        }
      }
    }
  }, [messages, status, refreshTasks, refreshUser]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  const busy = status === 'submitted' || status === 'streaming';
  const send = (text) => {
    const t = (text ?? input).trim();
    if (!t || busy) return;
    clearError?.();
    sendMessage({ text: t });
    setInput('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="py-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Bot className="h-6 w-6" />
            </span>
            <h2 className="font-semibold text-slate-900">Your study-plan agent</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
              It reads your schedule, documents and weak topics, then creates and edits dated tasks with tools. Every tool call is shown.
            </p>
            <div className="mt-5 grid gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-left text-sm text-slate-700 hover:border-brand-300 hover:bg-brand-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5 text-sm text-white">
                {m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('')}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2.5">
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-2">
                {m.parts.map((p, i) => {
                  if (p.type === 'text' && p.text) {
                    return (
                      <div key={i} className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-2.5">
                        <Markdown>{p.text}</Markdown>
                      </div>
                    );
                  }
                  if (p.type?.startsWith('tool-')) return <ToolCallCard key={p.toolCallId || i} part={p} />;
                  return null;
                })}
              </div>
            </div>
          ),
        )}

        {status === 'submitted' && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner className="h-4 w-4" /> Thinking about your plan…
          </div>
        )}
        {error && (
          <div className="flex flex-col items-start gap-2">
            <InlineError>{error.message || 'The agent failed to respond.'}</InlineError>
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
        className="border-t border-slate-200 p-3"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 focus-within:border-brand-500">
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
            placeholder="Ask the agent to plan or change your schedule…"
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm focus:outline-none"
            aria-label="Message the study-plan agent"
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" onClick={stop} aria-label="Stop">
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Send">
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
