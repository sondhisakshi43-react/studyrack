import { Pinecone } from '@pinecone-database/pinecone';
import { env } from '../../config/env.js';

/**
 * Production vector store. Each user gets their own Pinecone *namespace*,
 * so isolation is enforced by the index itself, not only by a filter.
 * Create the index once (dimension = EMBEDDING_DIMENSIONS, 768 by default, metric cosine).
 */
let client = null;
const ns = (userId) => {
  if (!env.PINECONE_API_KEY) throw new Error('PINECONE_API_KEY is not set');
  client ??= new Pinecone({ apiKey: env.PINECONE_API_KEY });
  return client.index({ name: env.PINECONE_INDEX, namespace: `user_${userId}` });
};

export const pineconeStore = {
  async upsert(userId, documentId, items) {
    const index = ns(userId);
    for (let i = 0; i < items.length; i += 100) {
      await index.upsert({
        records: items.slice(i, i + 100).map((it) => ({
          id: it.id,
          values: it.vector,
          metadata: { documentId: documentId.toString(), page: it.page },
        })),
      });
    }
  },

  async query(userId, vector, { topK, documentId }) {
    const res = await ns(userId).query({
      vector,
      topK,
      includeMetadata: false,
      ...(documentId ? { filter: { documentId: { $eq: documentId.toString() } } } : {}),
    });
    return (res.matches || []).map((m) => ({ id: m.id, score: m.score ?? 0 }));
  },

  async deleteDocument(userId, documentId) {
    await ns(userId).deleteMany({ filter: { documentId: { $eq: documentId.toString() } } });
  },
};
