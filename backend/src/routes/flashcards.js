import { Router } from 'express';
import { z } from 'zod';
import { FlashcardDeck } from '../models/FlashcardDeck.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { assertObjectId, notFound } from '../utils/errors.js';
import { generateFlashcardsBody } from '../ai/schemas.js';
import { createFlashcardDeck } from '../services/generate.js';

const router = Router();

// Leitner boxes -> days until next review (spaced repetition)
const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
const DAY = 24 * 60 * 60 * 1000;

const cardView = (c) => ({
  id: c._id.toString(),
  front: c.front,
  back: c.back,
  topic: c.topic,
  status: c.status,
  box: c.box,
  dueAt: c.dueAt,
  reviewCount: c.reviewCount,
});

const deckView = (d, { withCards = false } = {}) => {
  const now = Date.now();
  const counts = { new: 0, known: 0, unknown: 0, due: 0 };
  for (const c of d.cards) {
    counts[c.status]++;
    if (new Date(c.dueAt).getTime() <= now) counts.due++;
  }
  return {
    id: d._id.toString(),
    title: d.title,
    topic: d.topic,
    documentId: d.document ? d.document.toString() : null,
    cardCount: d.cards.length,
    counts,
    createdAt: d.createdAt,
    ...(withCards ? { cards: d.cards.map(cardView) } : {}),
  };
};

const ownDeck = async (req) => {
  assertObjectId(req.params.id, 'Deck');
  const d = await FlashcardDeck.findOne({ _id: req.params.id, user: req.user._id });
  if (!d) throw notFound('Deck');
  return d;
};

router.get('/', async (req, res) => {
  const decks = await FlashcardDeck.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ decks: decks.map((d) => deckView(d)) });
});

/** Spaced-repetition queue: every due card across all decks, oldest due first. */
router.get('/review-queue', async (req, res) => {
  const now = new Date();
  const decks = await FlashcardDeck.find({ user: req.user._id, 'cards.dueAt': { $lte: now } });
  const queue = decks
    .flatMap((d) =>
      d.cards.filter((c) => c.dueAt <= now).map((c) => ({ ...cardView(c), deckId: d._id.toString(), deckTitle: d.title })),
    )
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))
    .slice(0, 100);
  res.json({ cards: queue });
});

router.post('/generate', aiLimiter, validate(generateFlashcardsBody), async (req, res) => {
  const deck = await createFlashcardDeck(req.user._id, req.body);
  res.status(201).json({ deck: deckView(deck, { withCards: true }) });
});

router.get('/:id', async (req, res) => {
  res.json({ deck: deckView(await ownDeck(req), { withCards: true }) });
});

/** The exact Zod-validated object the model returned, before UI rendering. */
router.get('/:id/raw', async (req, res) => {
  res.json({ raw: (await ownDeck(req)).rawOutput });
});

router.post(
  '/:id/cards/:cardId/review',
  validate(z.object({ result: z.enum(['known', 'unknown']) })),
  async (req, res) => {
    const deck = await ownDeck(req);
    const card = deck.cards.id(req.params.cardId);
    if (!card) throw notFound('Card');

    if (req.body.result === 'known') {
      card.box = Math.min(card.box + 1, INTERVAL_DAYS.length - 1);
      card.dueAt = new Date(Date.now() + INTERVAL_DAYS[card.box] * DAY);
    } else {
      card.box = 0;
      card.dueAt = new Date(Date.now() + 10 * 60 * 1000); // see it again in 10 minutes
    }
    card.status = req.body.result;
    card.reviewCount += 1;
    card.lastReviewedAt = new Date();
    await deck.save();
    res.json({ card: cardView(card) });
  },
);

router.post('/:id/reset', async (req, res) => {
  const deck = await ownDeck(req);
  for (const c of deck.cards) Object.assign(c, { status: 'new', box: 0, dueAt: new Date(), reviewCount: 0 });
  await deck.save();
  res.json({ deck: deckView(deck, { withCards: true }) });
});

router.delete('/:id', async (req, res) => {
  const deck = await ownDeck(req);
  await deck.deleteOne();
  res.status(204).end();
});

export default router;
