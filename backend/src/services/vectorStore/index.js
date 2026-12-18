import { env } from '../../config/env.js';
import { mongoStore } from './mongoStore.js';
import { pineconeStore } from './pineconeStore.js';
import { chromaStore } from './chromaStore.js';

/**
 * Vector store adapter. Every implementation exposes the same 3 methods and
 * every method takes the userId, so no query can ever cross users:
 *   upsert(userId, documentId, items[{ id, vector, page }])
 *   query(userId, vector, { topK, documentId? }) -> [{ id, score }]
 *   deleteDocument(userId, documentId)
 */
const stores = { mongo: mongoStore, pinecone: pineconeStore, chroma: chromaStore };

export const vectorStore = stores[env.VECTOR_STORE];
export const vectorStoreName = env.VECTOR_STORE;
