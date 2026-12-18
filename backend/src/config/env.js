import 'dotenv/config';
import { z } from 'zod';

/**
 * All configuration comes from environment variables (never from the repo).
 * Validated once at startup so a missing secret fails fast with a clear message.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(5000),
  // Empty in development = built-in local MongoDB (see config/db.js). Required in production.
  MONGODB_URI: z.string().default(''),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),

  // AI providers. Defaults use free tiers only: Gemini (chat + embeddings),
  // Groq Whisper (speech-to-text) and the browser's speechSynthesis (text-to-speech).
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),

  CHAT_PROVIDER: z.enum(['google', 'groq', 'openai']).default('google'),
  CHAT_MODEL: z.string().default('gemini-3.5-flash-lite'),
  EMBEDDING_PROVIDER: z.enum(['google', 'openai']).default('google'),
  EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  // Must match your Pinecone index dimension. Changing it means re-uploading documents.
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
  TRANSCRIPTION_PROVIDER: z.enum(['groq', 'openai']).default('groq'),
  TRANSCRIPTION_MODEL: z.string().default('whisper-large-v3-turbo'),
  TTS_PROVIDER: z.enum(['browser', 'google', 'openai']).default('browser'),
  TTS_MODEL: z.string().default('tts-1'),
  TTS_VOICE: z.string().default('alloy'),

  // Vector store: pinecone (production), chroma (local server), mongo (zero-setup fallback)
  VECTOR_STORE: z.enum(['pinecone', 'chroma', 'mongo']).default('mongo'),
  PINECONE_API_KEY: z.string().optional(),
  PINECONE_INDEX: z.string().default('studyrack'),
  CHROMA_URL: z.string().default('http://localhost:8000'),
  CHROMA_COLLECTION: z.string().default('studyrack_chunks'),

  // RAG tuning
  CHUNK_SIZE: z.coerce.number().default(1000),
  CHUNK_OVERLAP: z.coerce.number().default(200),
  RETRIEVAL_TOP_K: z.coerce.number().default(5),
  // Cosine cut-off for "this chunk is relevant". Empty = a default measured per embedding model:
  // Gemini scores unrelated text ~0.45-0.55 and related text ~0.7+, so 0.6; OpenAI 3-small uses 0.3.
  MIN_RELEVANCE: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().optional()),

  // Uploads + limits
  MAX_UPLOAD_MB: z.coerce.number().default(10),
  MAX_PAGES: z.coerce.number().default(300),
  AI_RATE_LIMIT_PER_MIN: z.coerce.number().default(20),
}).refine((e) => e.NODE_ENV !== 'production' || e.MONGODB_URI, {
  path: ['MONGODB_URI'],
  message: 'MONGODB_URI is required in production',
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
env.MIN_RELEVANCE ??= env.EMBEDDING_PROVIDER === 'google' ? 0.6 : 0.3;

// Google retired the 1.5 / 2.0 / 2.5 Gemini chat models for new API users (404 "no longer
// available to new users"). A stale CHAT_MODEL in a hosting dashboard would silently break
// every AI feature, so swap it for the current free model and say so in the logs.
const RETIRED_GEMINI = /^gemini-(1\.5|2\.0|2\.5)-/;
if (env.CHAT_PROVIDER === 'google' && RETIRED_GEMINI.test(env.CHAT_MODEL) && env.NODE_ENV !== 'test') {
  console.warn(`CHAT_MODEL=${env.CHAT_MODEL} is retired by Google; using gemini-3.5-flash-lite. Update CHAT_MODEL to remove this warning.`);
  env.CHAT_MODEL = 'gemini-3.5-flash-lite';
}
// "https://app.vercel.app/" and "https://app.vercel.app" must both match the browser's Origin header
env.CLIENT_ORIGIN = env.CLIENT_ORIGIN.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean).join(',');
export const isProd = env.NODE_ENV === 'production';
