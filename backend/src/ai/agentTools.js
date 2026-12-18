import { tool } from 'ai';
import { z } from 'zod';
import mongoose from 'mongoose';
import { StudyTask } from '../models/StudyTask.js';
import { DocumentModel } from '../models/Document.js';
import { User } from '../models/User.js';
import { createQuiz } from '../services/generate.js';
import { weakTopics } from '../services/stats.js';
import { fromDateString, toDateString } from '../utils/dates.js';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Date in YYYY-MM-DD');
const taskType = z.enum(['study', 'revision', 'practice', 'mock-test']);

const taskView = (t) => ({
  taskId: t._id.toString(),
  title: t.title,
  date: toDateString(t.date),
  durationMinutes: t.durationMinutes,
  topic: t.topic,
  type: t.type,
  status: t.status,
});

/**
 * Tools are built per request and close over the authenticated user's id, so
 * the model can never act on another user's data — there is no userId argument
 * for it to fill in. Errors are thrown with a clear message: the AI SDK sends
 * them back to the model as a tool error (so it can recover) and to the UI as
 * an `output-error` part (so the user sees what failed).
 */
export function buildAgentTools(user) {
  const userId = user._id;

  const findOwnTask = async (taskId) => {
    if (!mongoose.isValidObjectId(taskId)) {
      throw new Error(`Task "${taskId}" does not exist. Call get_schedule to get valid task ids.`);
    }
    const task = await StudyTask.findOne({ _id: taskId, user: userId });
    if (!task) throw new Error(`Task "${taskId}" was not found in your schedule. Call get_schedule to get valid task ids.`);
    return task;
  };

  return {
    get_schedule: tool({
      description:
        "Read the student's study tasks (optionally within a date range) plus their exam name and date. Call before creating or editing tasks.",
      inputSchema: z.object({
        from: dateStr.optional(),
        to: dateStr.optional(),
      }),
      execute: async ({ from, to }) => {
        const filter = { user: userId };
        if (from || to) {
          filter.date = {};
          if (from) filter.date.$gte = new Date(`${from}T00:00:00.000Z`);
          if (to) filter.date.$lte = new Date(`${to}T23:59:59.999Z`);
        }
        const [tasks, fresh] = await Promise.all([
          StudyTask.find(filter).sort({ date: 1 }).limit(200),
          User.findById(userId),
        ]);
        return {
          exam: { name: fresh.examName || null, date: toDateString(fresh.examDate) },
          count: tasks.length,
          tasks: tasks.map(taskView),
        };
      },
    }),

    list_documents: tool({
      description: "List the student's uploaded study documents (titles and page counts) to plan around their real material.",
      inputSchema: z.object({}),
      execute: async () => {
        const docs = await DocumentModel.find({ user: userId, status: 'ready' }).sort({ createdAt: -1 }).limit(50);
        return docs.map((d) => ({ documentId: d._id.toString(), title: d.title, pages: d.pageCount }));
      },
    }),

    get_weak_topics: tool({
      description: 'Get per-topic quiz accuracy for the student, weakest first. Use to give weak topics extra revision time.',
      inputSchema: z.object({}),
      execute: async () => {
        const topics = await weakTopics(userId);
        return topics.length ? topics : { message: 'No quiz attempts yet, so no weak topics are known.' };
      },
    }),

    set_exam_date: tool({
      description: "Save the student's exam name and date (drives the dashboard countdown).",
      inputSchema: z.object({
        examName: z.string().min(2).max(120),
        examDate: dateStr,
      }),
      execute: async ({ examName, examDate }) => {
        const date = fromDateString(examDate);
        await User.updateOne({ _id: userId }, { examName, examDate: date });
        return { saved: true, examName, examDate };
      },
    }),

    create_study_tasks: tool({
      description:
        'Create one or more dated study tasks in the schedule. Put a whole multi-day plan in a single call (max 40 tasks).',
      inputSchema: z.object({
        tasks: z
          .array(
            z.object({
              title: z.string().min(3).max(200),
              date: dateStr,
              durationMinutes: z.number().int().min(10).max(480),
              topic: z.string().max(120).optional(),
              type: taskType,
              description: z.string().max(500).optional(),
              documentId: z.string().optional().describe('documentId from list_documents, if the task uses one'),
            }),
          )
          .min(1)
          .max(40),
      }),
      execute: async ({ tasks }) => {
        const ownDocs = new Set(
          (await DocumentModel.find({ user: userId }).select('_id')).map((d) => d._id.toString()),
        );
        const docs = tasks.map((t) => ({
          user: userId,
          title: t.title,
          date: fromDateString(t.date),
          durationMinutes: t.durationMinutes,
          topic: t.topic || '',
          type: t.type,
          description: t.description || '',
          document: t.documentId && ownDocs.has(t.documentId) ? t.documentId : null,
          createdBy: 'agent',
        }));
        const created = await StudyTask.insertMany(docs);
        return { created: created.length, tasks: created.map(taskView) };
      },
    }),

    update_task: tool({
      description: 'Update an existing task by its taskId (from get_schedule): reschedule, rename, change duration or mark done/skipped.',
      inputSchema: z.object({
        taskId: z.string(),
        title: z.string().min(3).max(200).optional(),
        date: dateStr.optional(),
        durationMinutes: z.number().int().min(10).max(480).optional(),
        topic: z.string().max(120).optional(),
        type: taskType.optional(),
        status: z.enum(['pending', 'done', 'skipped']).optional(),
      }),
      execute: async ({ taskId, date, ...rest }) => {
        const task = await findOwnTask(taskId);
        Object.assign(task, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
        if (date) task.date = fromDateString(date);
        await task.save();
        return { updated: true, task: taskView(task) };
      },
    }),

    delete_task: tool({
      description: 'Delete a task by its taskId (from get_schedule).',
      inputSchema: z.object({ taskId: z.string() }),
      execute: async ({ taskId }) => {
        const task = await findOwnTask(taskId);
        await task.deleteOne();
        return { deleted: true, taskId };
      },
    }),

    generate_quiz: tool({
      description:
        'Generate a multiple-choice practice quiz from the student material (by documentId and/or topic). Only when the student asks for a quiz.',
      inputSchema: z.object({
        documentId: z.string().optional(),
        topic: z.string().max(120).optional(),
        count: z.number().int().min(5).max(10).default(5),
        difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
      }),
      execute: async ({ documentId, topic, count, difficulty }) => {
        if (!documentId && !topic) throw new Error('Provide a documentId or a topic.');
        if (documentId && !mongoose.isValidObjectId(documentId)) {
          throw new Error(`Document "${documentId}" does not exist. Call list_documents for valid ids.`);
        }
        const quiz = await createQuiz(userId, { documentId: documentId || null, topic: topic || '', count, difficulty });
        return { quizId: quiz._id.toString(), title: quiz.title, questions: quiz.questions.length, url: `/quizzes/${quiz._id}` };
      },
    }),
  };
}
