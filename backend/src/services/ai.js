import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/**
 * Single place where models are chosen. Every route asks this module for a model,
 * so swapping providers/models is a config change (see .env.example).
 *
 * Default setup is free-tier only:
 *   chat + embeddings -> Google Gemini (GOOGLE_GENERATIVE_AI_API_KEY)
 *   speech-to-text    -> Groq Whisper (GROQ_API_KEY)
 *   text-to-speech    -> the browser's built-in speechSynthesis (no key)
 *
 * Tests inject mock models through setModelOverrides() so the real pipeline runs
 * without network calls.
 */
let overrides = {};
const instances = {};

export function setModelOverrides(next = {}) {
  overrides = next;
}

const PROVIDERS = {
  google: { key: 'GOOGLE_GENERATIVE_AI_API_KEY', create: (apiKey) => createGoogleGenerativeAI({ apiKey }) },
  groq: { key: 'GROQ_API_KEY', create: (apiKey) => createGroq({ apiKey }) },
  openai: { key: 'OPENAI_API_KEY', create: (apiKey) => createOpenAI({ apiKey }) },
};

function provider(name, feature) {
  const def = PROVIDERS[name];
  const apiKey = env[def.key];
  if (!apiKey) throw new AppError(503, `${feature} is not configured on the server (missing ${def.key}).`);
  instances[name] ??= def.create(apiKey);
  return instances[name];
}

/** Which API keys the current configuration needs (used for the startup warning and /api/health). */
export function missingKeys() {
  const needed = new Set([env.CHAT_PROVIDER, env.EMBEDDING_PROVIDER, env.TRANSCRIPTION_PROVIDER]);
  if (env.TTS_PROVIDER !== 'browser') needed.add(env.TTS_PROVIDER);
  return [...needed].map((name) => PROVIDERS[name].key).filter((key) => !env[key]);
}

export const models = {
  chat: () => overrides.chat ?? provider(env.CHAT_PROVIDER, 'AI chat')(env.CHAT_MODEL),
  embedding: () => overrides.embedding ?? provider(env.EMBEDDING_PROVIDER, 'Embeddings').embeddingModel(env.EMBEDDING_MODEL),
  transcription: () =>
    overrides.transcription ?? provider(env.TRANSCRIPTION_PROVIDER, 'Speech-to-text').transcription(env.TRANSCRIPTION_MODEL),
  speech: () => {
    if (overrides.speech) return overrides.speech;
    if (env.TTS_PROVIDER === 'browser') throw new AppError(409, 'Server text-to-speech is off: answers are spoken by the browser.');
    return provider(env.TTS_PROVIDER, 'Text-to-speech').speech(env.TTS_MODEL);
  },
};

/**
 * Provider options for embeddings: smaller vectors (cheaper storage, fits the Pinecone
 * index) and, for Gemini, the task type that improves retrieval quality.
 */
export function embeddingOptions(task) {
  return {
    google: { outputDimensionality: env.EMBEDDING_DIMENSIONS, taskType: task === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' },
    openai: { dimensions: env.EMBEDDING_DIMENSIONS },
  };
}
