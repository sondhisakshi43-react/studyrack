import { Router } from 'express';
import { z } from 'zod';
import { Conversation } from '../models/Conversation.js';
import { DocumentModel } from '../models/Document.js';
import { validate } from '../middleware/validate.js';
import { assertObjectId, notFound } from '../utils/errors.js';
import { objectId } from '../ai/schemas.js';

const router = Router();

const summary = (c) => ({
  id: c._id.toString(),
  kind: c.kind,
  title: c.title,
  documentId: c.document ? c.document.toString() : null,
  messageCount: c.messages?.length ?? c.messageCount ?? 0,
  updatedAt: c.updatedAt,
});

async function assertOwnDocument(userId, documentId) {
  if (!documentId) return;
  if (!(await DocumentModel.exists({ _id: documentId, user: userId }))) throw notFound('Document');
}

const ownConversation = async (req) => {
  assertObjectId(req.params.id, 'Conversation');
  const c = await Conversation.findOne({ _id: req.params.id, user: req.user._id });
  if (!c) throw notFound('Conversation');
  return c;
};

router.get('/', async (req, res) => {
  const kind = req.query.kind === 'agent' ? 'agent' : 'chat';
  const list = await Conversation.aggregate([
    { $match: { user: req.user._id, kind } },
    { $sort: { updatedAt: -1 } },
    { $limit: 100 },
    { $project: { kind: 1, title: 1, document: 1, updatedAt: 1, messageCount: { $size: '$messages' } } },
  ]);
  res.json({ conversations: list.map(summary) });
});

router.post(
  '/',
  validate(z.object({ kind: z.enum(['chat', 'agent']).default('chat'), documentId: objectId.nullish() })),
  async (req, res) => {
    await assertOwnDocument(req.user._id, req.body.documentId);
    const c = await Conversation.create({
      user: req.user._id,
      kind: req.body.kind,
      document: req.body.documentId || null,
      title: req.body.kind === 'agent' ? 'Study plan session' : 'New conversation',
    });
    res.status(201).json({ conversation: { ...summary(c), messages: [] } });
  },
);

router.get('/:id', async (req, res) => {
  const c = await ownConversation(req);
  res.json({ conversation: { ...summary(c), messages: c.messages } });
});

/** Change the chat scope: one document or all (documentId: null). */
router.patch(
  '/:id',
  validate(z.object({ documentId: objectId.nullable().optional(), title: z.string().trim().min(1).max(120).optional() })),
  async (req, res) => {
    const c = await ownConversation(req);
    if (req.body.documentId !== undefined) {
      await assertOwnDocument(req.user._id, req.body.documentId);
      c.document = req.body.documentId;
    }
    if (req.body.title) c.title = req.body.title;
    await c.save();
    res.json({ conversation: summary(c) });
  },
);

router.delete('/:id', async (req, res) => {
  const c = await ownConversation(req);
  await c.deleteOne();
  res.status(204).end();
});

export default router;
