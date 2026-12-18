import { Router } from 'express';
import { z } from 'zod';
import { transcribe, generateSpeech, generateText } from 'ai';
import { env } from '../config/env.js';
import { DocumentModel } from '../models/Document.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { audioUpload, handleUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { AppError, notFound } from '../utils/errors.js';
import { models } from '../services/ai.js';
import { retrieve, formatSources, toCitations } from '../services/rag.js';
import { voiceSystemPrompt } from '../ai/prompts.js';
import { objectId } from '../ai/schemas.js';

/**
 * Voice mode = 3 small endpoints so the UI can show each state:
 *   recording (browser) -> /transcribe (transcribing) -> /ask (thinking) -> speaking
 * Speaking uses the browser's free speechSynthesis by default (TTS_PROVIDER=browser);
 * with TTS_PROVIDER=google|openai the UI fetches audio from /speak instead.
 */
const router = Router();
router.use(aiLimiter);

const VOICE_NOT_FOUND = "I couldn't find that in your uploaded material, so I won't guess.";
const speechMode = () => (env.TTS_PROVIDER === 'browser' ? 'browser' : 'server');

router.post('/transcribe', handleUpload(audioUpload), async (req, res) => {
  if (!req.file?.buffer?.length) throw new AppError(400, 'No audio received');
  let text = '';
  try {
    const result = await transcribe({ model: models.transcription(), audio: req.file.buffer, maxRetries: 1 });
    text = result.text?.trim() || '';
  } catch (err) {
    if (err.status) throw err;
    throw new AppError(502, 'Transcription failed. Please try again or type your question.');
  }
  if (!text) throw new AppError(422, "I couldn't hear anything. Please speak closer to the mic and try again.");
  res.json({ text });
});

router.post(
  '/ask',
  validate(z.object({ question: z.string().trim().min(2).max(1000), documentId: objectId.nullish() })),
  async (req, res) => {
    const { question, documentId } = req.body;
    if (documentId && !(await DocumentModel.exists({ _id: documentId, user: req.user._id, status: 'ready' }))) {
      throw notFound('Document');
    }
    const chunks = await retrieve(req.user._id, question, { documentId: documentId || null, topK: 4 });
    if (!chunks.length) return res.json({ answer: VOICE_NOT_FOUND, citations: [], found: false, speech: speechMode() });

    const { text } = await generateText({
      model: models.chat(),
      instructions: voiceSystemPrompt({ sources: formatSources(chunks) }),
      prompt: question,
      temperature: 0.2,
      maxOutputTokens: 250,
    });
    res.json({ answer: text.trim(), citations: toCitations(chunks), found: true, speech: speechMode() });
  },
);

router.post('/speak', validate(z.object({ text: z.string().trim().min(1).max(1500) })), async (req, res) => {
  const result = await generateSpeech({
    model: models.speech(),
    text: req.body.text,
    voice: env.TTS_VOICE,
    ...(env.TTS_PROVIDER === 'openai' && { outputFormat: 'mp3' }),
    maxRetries: 1,
  });
  res.setHeader('Content-Type', result.audio.mediaType || 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');
  res.send(Buffer.from(result.audio.uint8Array));
});

export default router;
