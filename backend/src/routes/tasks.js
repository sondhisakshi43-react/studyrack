import { Router } from 'express';
import { z } from 'zod';
import { StudyTask } from '../models/StudyTask.js';
import { DocumentModel } from '../models/Document.js';
import { validate } from '../middleware/validate.js';
import { assertObjectId, notFound } from '../utils/errors.js';
import { fromDateString } from '../utils/dates.js';
import { objectId } from '../ai/schemas.js';

/** Dashboard CRUD for study tasks — the same collection the agent's tools write to. */
const router = Router();

const fields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  durationMinutes: z.coerce.number().int().min(5).max(600),
  topic: z.string().trim().max(120),
  type: z.enum(['study', 'revision', 'practice', 'mock-test']),
  status: z.enum(['pending', 'done', 'skipped']),
  documentId: objectId.nullable(),
};

const createBody = z.object({
  title: fields.title,
  date: fields.date,
  description: fields.description.optional(),
  durationMinutes: fields.durationMinutes.optional(),
  topic: fields.topic.optional(),
  type: fields.type.optional(),
  documentId: fields.documentId.optional(),
});
const updateBody = z.object(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()])));

async function toDoc(userId, body) {
  const out = { ...body };
  if (body.date) out.date = fromDateString(body.date);
  if (body.documentId !== undefined) {
    if (body.documentId && !(await DocumentModel.exists({ _id: body.documentId, user: userId }))) {
      throw notFound('Document');
    }
    out.document = body.documentId;
    delete out.documentId;
  }
  return out;
}

const ownTask = async (req) => {
  assertObjectId(req.params.id, 'Task');
  const t = await StudyTask.findOne({ _id: req.params.id, user: req.user._id });
  if (!t) throw notFound('Task');
  return t;
};

router.get('/', async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.status && ['pending', 'done', 'skipped'].includes(req.query.status)) filter.status = req.query.status;
  const tasks = await StudyTask.find(filter).sort({ date: 1, createdAt: 1 }).limit(500);
  res.json({ tasks: tasks.map((t) => t.toPublic()) });
});

router.post('/', validate(createBody), async (req, res) => {
  const task = await StudyTask.create({ ...(await toDoc(req.user._id, req.body)), user: req.user._id, createdBy: 'user' });
  res.status(201).json({ task: task.toPublic() });
});

router.patch('/:id', validate(updateBody), async (req, res) => {
  const task = await ownTask(req);
  Object.assign(task, await toDoc(req.user._id, req.body));
  await task.save();
  res.json({ task: task.toPublic() });
});

router.delete('/:id', async (req, res) => {
  const task = await ownTask(req);
  await task.deleteOne();
  res.status(204).end();
});

export default router;
