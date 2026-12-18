import { generateText, Output, NoObjectGeneratedError } from 'ai';
import { DocumentModel } from '../models/Document.js';
import { FlashcardDeck } from '../models/FlashcardDeck.js';
import { Quiz } from '../models/Quiz.js';
import { AppError } from '../utils/errors.js';
import { models } from './ai.js';
import { gatherMaterial, formatMaterial } from './rag.js';
import { flashcardSetSchema, quizSchema } from '../ai/schemas.js';
import { flashcardPrompt, quizPrompt } from '../ai/prompts.js';

async function loadScope(userId, documentId) {
  if (!documentId) return null;
  const doc = await DocumentModel.findOne({ _id: documentId, user: userId });
  if (!doc) throw new AppError(404, 'Document not found');
  if (doc.status !== 'ready') throw new AppError(409, 'This document is still processing or failed to process');
  return doc;
}

async function material(userId, { documentId, topic }) {
  const m = await gatherMaterial(userId, { documentId, topic });
  if (!m.length) {
    throw new AppError(
      422,
      topic
        ? `I couldn't find anything about "${topic}" in your material, so I won't invent questions.`
        : 'No processed material found. Upload a PDF first.',
    );
  }
  return formatMaterial(m);
}

/** Structured generation with Zod validation; one retry if the model returns invalid JSON. */
async function generateStructured({ schema, name, prompt }) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await generateText({
        model: models.chat(),
        output: Output.object({ schema, name }),
        prompt,
        temperature: 0.4,
        maxOutputTokens: 4000,
        maxRetries: 2,
      });
      return result.output;
    } catch (err) {
      if (NoObjectGeneratedError.isInstance(err) && attempt === 1) continue;
      if (NoObjectGeneratedError.isInstance(err)) {
        throw new AppError(502, 'The AI returned output that failed schema validation. Please try again.');
      }
      throw err;
    }
  }
  return null;
}

export async function createFlashcardDeck(userId, { documentId, topic, count }) {
  const doc = await loadScope(userId, documentId);
  const prompt = flashcardPrompt({ material: await material(userId, { documentId, topic }), count, topic });
  const output = await generateStructured({ schema: flashcardSetSchema, name: 'flashcards', prompt });

  return FlashcardDeck.create({
    user: userId,
    document: doc?._id ?? null,
    title: output.title,
    topic,
    cards: output.cards.map((c) => ({ ...c })),
    rawOutput: output,
  });
}

export async function createQuiz(userId, { documentId, topic, count, difficulty }) {
  const doc = await loadScope(userId, documentId);
  const prompt = quizPrompt({ material: await material(userId, { documentId, topic }), count, topic, difficulty });
  const output = await generateStructured({ schema: quizSchema, name: 'quiz', prompt });

  return Quiz.create({
    user: userId,
    document: doc?._id ?? null,
    title: output.title,
    topic,
    questions: output.questions,
    rawOutput: output,
  });
}
