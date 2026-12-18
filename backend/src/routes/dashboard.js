import { Router } from 'express';
import { DocumentModel } from '../models/Document.js';
import { FlashcardDeck } from '../models/FlashcardDeck.js';
import { Quiz, QuizAttempt } from '../models/Quiz.js';
import { StudyTask } from '../models/StudyTask.js';
import { Conversation } from '../models/Conversation.js';
import { weakTopics } from '../services/stats.js';

const router = Router();

/** One call that powers the dashboard overview (all queries scoped to req.user). */
router.get('/', async (req, res) => {
  const user = req.user._id;
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  const [documents, decks, quizzes, conversations, tasks, recentAttempts, topics, dueAgg] = await Promise.all([
    DocumentModel.countDocuments({ user, status: 'ready' }),
    FlashcardDeck.countDocuments({ user }),
    Quiz.countDocuments({ user }),
    Conversation.countDocuments({ user, kind: 'chat' }),
    StudyTask.find({ user }).select('status date'),
    QuizAttempt.find({ user }).sort({ createdAt: -1 }).limit(5).populate('quiz', 'title'),
    weakTopics(user, { limit: 5 }),
    FlashcardDeck.aggregate([
      { $match: { user } },
      { $unwind: '$cards' },
      { $match: { 'cards.dueAt': { $lte: new Date() } } },
      { $count: 'due' },
    ]),
  ]);

  const done = tasks.filter((t) => t.status === 'done').length;
  const overdue = tasks.filter((t) => t.status === 'pending' && t.date < startOfToday).length;

  res.json({
    exam: { name: req.user.examName || null, date: req.user.examDate },
    counts: { documents, decks, quizzes, conversations, dueCards: dueAgg[0]?.due ?? 0 },
    tasks: { total: tasks.length, done, overdue, progress: tasks.length ? Math.round((done / tasks.length) * 100) : 0 },
    recentAttempts: recentAttempts.map((a) => ({
      id: a._id.toString(),
      quizId: a.quiz?._id?.toString() ?? null,
      quizTitle: a.quiz?.title ?? 'Deleted quiz',
      percentage: a.percentage,
      createdAt: a.createdAt,
    })),
    weakTopics: topics,
  });
});

export default router;
