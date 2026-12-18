import { QuizAttempt } from '../models/Quiz.js';

/**
 * Weak-topic detection (Exam Prep flavour): accuracy per question topic
 * across all of the user's quiz attempts. Topics under 70% are "weak".
 */
export async function weakTopics(userId, { limit = 8 } = {}) {
  const rows = await QuizAttempt.aggregate([
    { $match: { user: userId } },
    { $unwind: '$answers' },
    {
      $group: {
        _id: '$answers.topic',
        attempted: { $sum: 1 },
        correct: { $sum: { $cond: ['$answers.correct', 1, 0] } },
      },
    },
    { $project: { _id: 0, topic: '$_id', attempted: 1, correct: 1, accuracy: { $divide: ['$correct', '$attempted'] } } },
    { $sort: { accuracy: 1, attempted: -1 } },
  ]);
  return rows.slice(0, limit).map((r) => ({
    ...r,
    accuracy: Math.round(r.accuracy * 100),
    weak: r.accuracy < 0.7,
  }));
}
