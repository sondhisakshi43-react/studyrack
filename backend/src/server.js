import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { missingKeys } from './services/ai.js';

await connectDB(env.MONGODB_URI);

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`StudyRack API listening on http://localhost:${env.PORT} (vector store: ${env.VECTOR_STORE})`);
  const missing = missingKeys();
  if (missing.length) console.warn(`Missing ${missing.join(', ')}: the AI features that need them will return 503.`);
});

const shutdown = (signal) => {
  console.log(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
