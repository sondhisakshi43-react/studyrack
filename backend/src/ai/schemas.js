import { z } from 'zod';

/**
 * Zod schemas for structured output. These are passed to the model as JSON
 * Schema (via Output.object) AND used by the AI SDK to validate the response —
 * anything that does not match is rejected before it reaches the database/UI.
 */

export const flashcardSetSchema = z.object({
  title: z.string().min(3).max(120).describe('Short title for this deck'),
  cards: z
    .array(
      z.object({
        front: z.string().min(3).max(300).describe('Question or term'),
        back: z.string().min(1).max(800).describe('Concise answer from the material'),
        topic: z.string().min(2).max(60).describe('2-4 word topic label'),
      }),
    )
    .min(3)
    .max(30),
});

export const quizSchema = z.object({
  title: z.string().min(3).max(120).describe('Short title for this quiz'),
  questions: z
    .array(
      z.object({
        question: z.string().min(5).max(500),
        options: z.array(z.string().min(1).max(200)).length(4).describe('Exactly 4 answer options'),
        correctIndex: z.number().int().min(0).max(3).describe('0-based index of the correct option'),
        explanation: z.string().min(10).max(800).describe('Why the answer is correct, citing the page'),
        topic: z.string().min(2).max(60).describe('2-4 word topic label'),
        difficulty: z.enum(['easy', 'medium', 'hard']),
      }),
    )
    .min(5, 'A quiz needs at least 5 questions')
    .max(15),
});

// ---- request body schemas ----
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const generateFlashcardsBody = z
  .object({
    documentId: objectId.nullish(),
    topic: z.string().trim().max(120).optional().default(''),
    count: z.coerce.number().int().min(3).max(30).default(10),
  })
  .refine((b) => b.documentId || b.topic, { message: 'Choose a document or enter a topic' });

export const generateQuizBody = z
  .object({
    documentId: objectId.nullish(),
    topic: z.string().trim().max(120).optional().default(''),
    count: z.coerce.number().int().min(5).max(15).default(5),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  })
  .refine((b) => b.documentId || b.topic, { message: 'Choose a document or enter a topic' });

export { objectId };
