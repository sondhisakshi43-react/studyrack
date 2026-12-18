import { Router } from 'express';
import {
  streamText,
  convertToModelMessages,
  createUIMessageStream,
  pipeUIMessageStreamToResponse,
  toUIMessageStream,
  createIdGenerator,
} from 'ai';
import { Conversation } from '../models/Conversation.js';
import { DocumentModel } from '../models/Document.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { AppError, assertObjectId, notFound } from '../utils/errors.js';
import { models } from '../services/ai.js';
import { retrieve, formatSources, toCitations } from '../services/rag.js';
import { chatSystemPrompt, NOT_FOUND_MESSAGE } from '../ai/prompts.js';
import {
  parseIncoming,
  withIncoming,
  messageText,
  lastUserText,
  streamErrorMessage,
  titleFrom,
  HISTORY_LIMIT,
} from '../utils/messages.js';

const router = Router();
const generateId = createIdGenerator({ prefix: 'msg', size: 16 });

const REFERENCE_WORDS = /\b(it|its|this|that|these|those|they|them|their|he|she|his|her|above|previous|more|again|elaborate|example|why)\b/i;
export const isFollowUp = (q) => q.split(/\s+/).length <= 12 && REFERENCE_WORDS.test(q);

/**
 * POST /api/chat  { conversationId, message }
 * upload -> chunk -> embed (done at upload) -> retrieve -> stream -> cite
 *
 * Stream contents (AI SDK UI message stream protocol):
 *   data-status (transient)  "Searching your notes…"
 *   data-citations           [{ n, documentTitle, page, snippet }]  (persisted with the message)
 *   text                     streamed answer with [n] markers
 */
router.post('/', aiLimiter, async (req, res) => {
  const { conversationId } = req.body || {};
  assertObjectId(conversationId, 'Conversation');
  const message = parseIncoming(req.body);

  const convo = await Conversation.findOne({ _id: conversationId, user: req.user._id, kind: 'chat' });
  if (!convo) throw notFound('Conversation');

  let scopeDoc = null;
  if (convo.document) {
    scopeDoc = await DocumentModel.findOne({ _id: convo.document, user: req.user._id });
    if (!scopeDoc) throw new AppError(409, 'The document this chat was scoped to no longer exists');
    if (scopeDoc.status !== 'ready') throw new AppError(409, 'That document is still processing');
  }
  models.chat(); // 503 early if AI is not configured

  const messages = withIncoming(convo.messages, message);
  const question = messageText(message);
  // follow-ups that point back ("what does IT produce?", "explain that more") need the
  // previous question for retrieval; self-contained questions are searched on their own
  const previous = lastUserText(messages, messages.length - 1);
  const retrievalQuery = previous && isFollowUp(question) ? `${previous}\n${question}` : question;

  const stream = createUIMessageStream({
    originalMessages: messages,
    generateId,
    onError: streamErrorMessage,
    onEnd: async ({ messages: finalMessages }) => {
      await Conversation.updateOne(
        { _id: convo._id, user: req.user._id },
        {
          messages: finalMessages,
          ...(convo.messages.length === 0 ? { title: titleFrom(question) } : {}),
        },
      );
    },
    execute: async ({ writer }) => {
      writer.write({ type: 'start' });
      writer.write({ type: 'data-status', data: { message: 'Searching your notes…' }, transient: true });

      const chunks = await retrieve(req.user._id, retrievalQuery, { documentId: scopeDoc?._id ?? null });
      writer.write({ type: 'data-citations', data: { citations: toCitations(chunks), found: chunks.length > 0 } });

      // Honest fallback: nothing relevant retrieved -> do not call the LLM at all.
      if (!chunks.length) {
        const id = generateId();
        writer.write({ type: 'text-start', id });
        writer.write({ type: 'text-delta', id, delta: NOT_FOUND_MESSAGE });
        writer.write({ type: 'text-end', id });
        writer.write({ type: 'finish', finishReason: 'stop' });
        return;
      }

      writer.write({ type: 'data-status', data: { message: 'Writing answer…' }, transient: true });
      const result = streamText({
        model: models.chat(),
        instructions: chatSystemPrompt({
          sources: formatSources(chunks),
          scopeLabel: scopeDoc ? `the document "${scopeDoc.title}"` : 'all uploaded documents',
          examName: req.user.examName,
        }),
        messages: await convertToModelMessages(messages.slice(-HISTORY_LIMIT)),
        temperature: 0.2,
        maxOutputTokens: 800,
      });
      writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false, onError: streamErrorMessage }));
    },
  });

  await pipeUIMessageStreamToResponse({ response: res, stream });
});

export default router;
