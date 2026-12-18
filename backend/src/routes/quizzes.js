import { Router } from 'express';
import { z } from 'zod';
import { Quiz, QuizAttempt } from '../models/Quiz.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { AppError, assertObjectId, notFound } from '../utils/errors.js';
import { generateQuizBody } from '../ai/schemas.js';
import { createQuiz } from '../services/generate.js';
import { weakTopics } from '../services/stats.js';

const router = Router();

const answersBody = z.object({
  answers: z
    .array(z.object({ questionId: z.string(), selectedIndex: z.number().int().min(0).max(3).nullable() }))
    .max(50),
});

/** Server-side scoring: answers are never sent to the client before submission. */
export function scoreQuiz(quiz, answers) {
  const byId = new Map(answers.map((a) => [a.questionId, a.selectedIndex]));
  const results = quiz.questions.map((q) => {
    const selectedIndex = byId.has(q._id.toString()) ? byId.get(q._id.toString()) : null;
    return {
      questionId: q._id.toString(),
      question: q.question,
      options: q.options,
      selectedIndex,
      correctIndex: q.correctIndex,
      correct: selectedIndex === q.correctIndex,
      explanation: q.explanation,
      topic: q.topic,
    };
  });
  const score = results.filter((r) => r.correct).length;
  return { results, score, total: results.length, percentage: Math.round((score / results.length) * 100) };
}

const listView = (q, attempts) => {
  const mine = attempts.filter((a) => a.quiz.toString() === q._id.toString());
  return {
    id: q._id.toString(),
    title: q.title,
    topic: q.topic,
    documentId: q.document ? q.document.toString() : null,
    questionCount: q.questions.length,
    attempts: mine.length,
    bestPercentage: mine.length ? Math.max(...mine.map((a) => a.percentage)) : null,
    shareId: q.shareId,
    createdAt: q.createdAt,
  };
};

const ownQuiz = async (req) => {
  assertObjectId(req.params.id, 'Quiz');
  const q = await Quiz.findOne({ _id: req.params.id, user: req.user._id });
  if (!q) throw notFound('Quiz');
  return q;
};

router.get('/', async (req, res) => {
  const [quizzes, attempts] = await Promise.all([
    Quiz.find({ user: req.user._id }).sort({ createdAt: -1 }),
    QuizAttempt.find({ user: req.user._id }).select('quiz percentage'),
  ]);
  res.json({ quizzes: quizzes.map((q) => listView(q, attempts)) });
});

router.post('/generate', aiLimiter, validate(generateQuizBody), async (req, res) => {
  const quiz = await createQuiz(req.user._id, req.body);
  res.status(201).json({ quiz: listView(quiz, []) });
});

/** Attempt history across all quizzes (newest first). */
router.get('/attempts', async (req, res) => {
  const attempts = await QuizAttempt.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('quiz', 'title');
  res.json({
    attempts: attempts.map((a) => ({
      id: a._id.toString(),
      quizId: a.quiz?._id?.toString() ?? null,
      quizTitle: a.quiz?.title ?? 'Deleted quiz',
      score: a.score,
      total: a.total,
      percentage: a.percentage,
      createdAt: a.createdAt,
    })),
  });
});

router.get('/weak-topics', async (req, res) => {
  res.json({ topics: await weakTopics(req.user._id, { limit: 20 }) });
});

router.get('/:id', async (req, res) => {
  const quiz = await ownQuiz(req);
  res.json({ quiz: { ...quiz.toAttemptView(), shareId: quiz.shareId } });
});

router.get('/:id/raw', async (req, res) => {
  res.json({ raw: (await ownQuiz(req)).rawOutput });
});

router.post('/:id/attempts', validate(answersBody), async (req, res) => {
  const quiz = await ownQuiz(req);
  const scored = scoreQuiz(quiz, req.body.answers);
  const attempt = await QuizAttempt.create({
    user: req.user._id,
    quiz: quiz._id,
    answers: scored.results.map((r) => ({
      questionId: r.questionId,
      selectedIndex: r.selectedIndex,
      correct: r.correct,
      topic: r.topic,
    })),
    score: scored.score,
    total: scored.total,
    percentage: scored.percentage,
  });
  res.status(201).json({ attemptId: attempt._id.toString(), ...scored });
});

router.get('/:id/attempts/:attemptId', async (req, res) => {
  const quiz = await ownQuiz(req);
  assertObjectId(req.params.attemptId, 'Attempt');
  const attempt = await QuizAttempt.findOne({ _id: req.params.attemptId, quiz: quiz._id, user: req.user._id });
  if (!attempt) throw notFound('Attempt');
  const scored = scoreQuiz(quiz, attempt.answers);
  res.json({ attemptId: attempt._id.toString(), createdAt: attempt.createdAt, ...scored });
});

router.post('/:id/share', async (req, res) => {
  const quiz = await ownQuiz(req);
  quiz.ensureShareId();
  await quiz.save();
  res.json({ shareId: quiz.shareId });
});

router.delete('/:id/share', async (req, res) => {
  const quiz = await ownQuiz(req);
  quiz.shareId = undefined;
  await quiz.save();
  res.status(204).end();
});

router.delete('/:id', async (req, res) => {
  const quiz = await ownQuiz(req);
  await QuizAttempt.deleteMany({ quiz: quiz._id, user: req.user._id });
  await quiz.deleteOne();
  res.status(204).end();
});

/* ---------- public (shareable link) router: no auth, read-only, answers checked server-side ---------- */
export const publicQuizRouter = Router();

publicQuizRouter.get('/:shareId', async (req, res) => {
  const quiz = await Quiz.findOne({ shareId: req.params.shareId });
  if (!quiz) throw notFound('Quiz');
  const v = quiz.toAttemptView();
  res.json({ quiz: { title: v.title, topic: v.topic, questions: v.questions } });
});

publicQuizRouter.post('/:shareId/check', validate(answersBody), async (req, res) => {
  const quiz = await Quiz.findOne({ shareId: req.params.shareId });
  if (!quiz) throw notFound('Quiz');
  if (!req.body.answers.length) throw new AppError(400, 'Answer at least one question');
  res.json(scoreQuiz(quiz, req.body.answers)); // not stored: public visitors have no account
});

export default router;
