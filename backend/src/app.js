import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { vectorStoreName } from './services/vectorStore/index.js';
import { missingKeys } from './services/ai.js';
import authRoutes from './routes/auth.js';
import documentRoutes from './routes/documents.js';
import conversationRoutes from './routes/conversations.js';
import chatRoutes from './routes/chat.js';
import flashcardRoutes from './routes/flashcards.js';
import quizRoutes, { publicQuizRouter } from './routes/quizzes.js';
import voiceRoutes from './routes/voice.js';
import agentRoutes from './routes/agent.js';
import taskRoutes from './routes/tasks.js';
import dashboardRoutes from './routes/dashboard.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Render/Railway proxy: correct client IP for rate limits

  const origins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim());
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: origins, credentials: false }));
  app.use(express.json({ limit: '200kb' }));
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, vectorStore: vectorStoreName, aiConfigured: missingKeys().length === 0, chatModel: env.CHAT_MODEL }),
  );

  app.use('/api/auth', authRoutes);
  app.use(
    '/api/public/quizzes',
    rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false }),
    publicQuizRouter,
  );

  // everything below requires a valid JWT
  app.use('/api', requireAuth);
  app.use('/api/documents', documentRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/flashcards', flashcardRoutes);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/voice', voiceRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
