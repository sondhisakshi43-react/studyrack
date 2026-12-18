import { z } from 'zod';
import { AppError } from './errors.js';

/** The client sends only the newest user message; history comes from MongoDB. */
export const incomingMessageSchema = z.object({
  id: z.string().min(1).max(100),
  role: z.literal('user'),
  parts: z
    .array(z.object({ type: z.literal('text'), text: z.string().min(1).max(4000) }))
    .min(1)
    .max(5),
});

export const messageText = (m) =>
  (m?.parts || [])
    .filter((p) => p.type === 'text')
    .map((p) => p.text)
    .join('\n')
    .trim();

export function lastUserText(messages, before = messages.length) {
  for (let i = before - 1; i >= 0; i--) if (messages[i].role === 'user') return messageText(messages[i]);
  return '';
}

export function parseIncoming(body) {
  const r = incomingMessageSchema.safeParse(body?.message);
  if (!r.success) throw new AppError(400, 'Invalid message');
  return r.data;
}

/** Map any thrown error to a short, safe message for the stream. */
export function streamErrorMessage(err) {
  if (err?.status === 503) return err.message;
  const msg = err?.message || '';
  if (err?.statusCode === 429 || /rate limit|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
    return 'The free AI quota is used up for the moment. Please wait a minute and try again.';
  }
  if (err?.statusCode === 404 || /no longer available|not found/i.test(msg)) {
    return 'The configured AI model is not available. The server admin needs to update CHAT_MODEL.';
  }
  if (err?.statusCode === 401 || err?.statusCode === 403 || /api key/i.test(msg)) {
    return 'The AI provider rejected the server API key. The server admin needs to check it.';
  }
  return 'Something went wrong while generating the answer. Please try again.';
}

/**
 * Stored history + the incoming user message. If the message id is already
 * stored (client hit "retry"/regenerate), drop it and everything after it so
 * the turn is replaced instead of duplicated.
 */
export function withIncoming(stored, message) {
  const idx = stored.findIndex((m) => m.id === message.id);
  return [...(idx >= 0 ? stored.slice(0, idx) : stored), message];
}

export const titleFrom = (text) => (text.length > 60 ? `${text.slice(0, 57)}…` : text) || 'New conversation';

/** Keep only the recent turns for the model (token control). */
export const HISTORY_LIMIT = 10;
