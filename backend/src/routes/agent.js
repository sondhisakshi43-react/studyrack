import { Router } from 'express';
import {
  streamText,
  convertToModelMessages,
  createUIMessageStream,
  pipeUIMessageStreamToResponse,
  toUIMessageStream,
  createIdGenerator,
  isStepCount,
} from 'ai';
import { Conversation } from '../models/Conversation.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { assertObjectId, notFound } from '../utils/errors.js';
import { models } from '../services/ai.js';
import { buildAgentTools } from '../ai/agentTools.js';
import { agentSystemPrompt } from '../ai/prompts.js';
import { parseIncoming, withIncoming, messageText, streamErrorMessage, titleFrom, HISTORY_LIMIT } from '../utils/messages.js';
import { DATE_RE, toDateString, todayString } from '../utils/dates.js';

const router = Router();
const generateId = createIdGenerator({ prefix: 'msg', size: 16 });

/**
 * POST /api/agent  { conversationId, message, today? }
 * Tool-calling loop: the model decides which tools to call; up to 10 steps
 * (e.g. get_schedule -> list_documents -> get_weak_topics -> create_study_tasks -> summary).
 * Tool calls/results stream to the client as typed tool parts, so the UI can show
 * each tool's name, arguments, status and result (tool-call transparency).
 */
router.post('/', aiLimiter, async (req, res) => {
  const { conversationId } = req.body || {};
  assertObjectId(conversationId, 'Conversation');
  const message = parseIncoming(req.body);
  const today = DATE_RE.test(req.body.today || '') ? req.body.today : todayString();

  const convo = await Conversation.findOne({ _id: conversationId, user: req.user._id, kind: 'agent' });
  if (!convo) throw notFound('Conversation');
  models.chat();

  const messages = withIncoming(convo.messages, message);

  const stream = createUIMessageStream({
    originalMessages: messages,
    generateId,
    onError: streamErrorMessage,
    onEnd: async ({ messages: finalMessages }) => {
      await Conversation.updateOne(
        { _id: convo._id, user: req.user._id },
        {
          messages: finalMessages,
          ...(convo.messages.length === 0 ? { title: titleFrom(messageText(message)) } : {}),
        },
      );
    },
    execute: async ({ writer }) => {
      const result = streamText({
        model: models.chat(),
        instructions: agentSystemPrompt({
          today,
          examName: req.user.examName,
          examDate: toDateString(req.user.examDate),
        }),
        messages: await convertToModelMessages(messages.slice(-HISTORY_LIMIT)),
        tools: buildAgentTools(req.user),
        stopWhen: isStepCount(10),
        temperature: 0.2,
        maxOutputTokens: 3000,
      });
      // redactToolErrors: false keeps each tool's own error text (with its recovery hint) on the tool card
      writer.merge(toUIMessageStream({ stream: result.stream, onError: streamErrorMessage, redactToolErrors: false }));
    },
  });

  await pipeUIMessageStreamToResponse({ response: res, stream });
});

export default router;
