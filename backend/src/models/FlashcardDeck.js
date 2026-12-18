import mongoose from 'mongoose';

const cardSchema = new mongoose.Schema({
  front: { type: String, required: true },
  back: { type: String, required: true },
  topic: { type: String, default: 'General' },
  // review state: new -> known/unknown (Leitner box drives spaced repetition)
  status: { type: String, enum: ['new', 'known', 'unknown'], default: 'new' },
  box: { type: Number, default: 0, min: 0, max: 5 },
  dueAt: { type: Date, default: () => new Date() },
  reviewCount: { type: Number, default: 0 },
  lastReviewedAt: { type: Date, default: null },
});

const deckSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    title: { type: String, required: true, maxlength: 200 },
    topic: { type: String, default: '' },
    cards: [cardSchema],
    // the exact Zod-validated object returned by the model (shown in "raw output" view)
    rawOutput: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
);

export const FlashcardDeck = mongoose.model('FlashcardDeck', deckSchema);
