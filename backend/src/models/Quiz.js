import mongoose from 'mongoose';
import crypto from 'node:crypto';

const questionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  options: { type: [String], required: true },
  correctIndex: { type: Number, required: true },
  explanation: { type: String, required: true },
  topic: { type: String, default: 'General' },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
});

const quizSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    title: { type: String, required: true, maxlength: 200 },
    topic: { type: String, default: '' },
    questions: { type: [questionSchema], validate: (v) => v.length >= 5 },
    rawOutput: { type: mongoose.Schema.Types.Mixed },
    // stretch goal: shareable public link (opt-in per quiz)
    // No default: a sparse unique index skips documents WITHOUT the field, but it still
    // indexes null, so `default: null` made every second unshared quiz a duplicate key.
    shareId: { type: String, index: { unique: true, sparse: true } },
  },
  { timestamps: true },
);

quizSchema.methods.ensureShareId = function ensureShareId() {
  if (!this.shareId) this.shareId = crypto.randomBytes(9).toString('base64url');
  return this.shareId;
};

/** Public/attempt view: never leak answers before submission. */
quizSchema.methods.toAttemptView = function toAttemptView() {
  return {
    id: this._id.toString(),
    title: this.title,
    topic: this.topic,
    createdAt: this.createdAt,
    questions: this.questions.map((q) => ({
      id: q._id.toString(),
      question: q.question,
      options: q.options,
      topic: q.topic,
      difficulty: q.difficulty,
    })),
  };
};

export const Quiz = mongoose.model('Quiz', quizSchema);

const answerSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    selectedIndex: { type: Number, default: null },
    correct: { type: Boolean, required: true },
    topic: { type: String, default: 'General' },
  },
  { _id: false },
);

const attemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    answers: [answerSchema],
    score: { type: Number, required: true },
    total: { type: Number, required: true },
    percentage: { type: Number, required: true },
  },
  { timestamps: true },
);

export const QuizAttempt = mongoose.model('QuizAttempt', attemptSchema);
