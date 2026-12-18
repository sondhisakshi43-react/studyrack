import { Chunk } from '../../models/Chunk.js';
import { cosineSimilarity } from '../embeddings.js';

/**
 * Zero-setup fallback for local development: vectors stored on the Chunk
 * documents, cosine similarity computed in Node over the user's own chunks.
 * Fine for a few thousand chunks per user; use Pinecone/Chroma in production.
 */
export const mongoStore = {
  async upsert(userId, _documentId, items) {
    if (!items.length) return;
    await Chunk.bulkWrite(
      items.map((it) => ({
        updateOne: { filter: { _id: it.id, user: userId }, update: { $set: { embedding: it.vector } } },
      })),
    );
  },

  async query(userId, vector, { topK, documentId }) {
    const filter = { user: userId };
    if (documentId) filter.document = documentId;
    // explicit inclusion projection: only the id and the (normally hidden) vector
    const rows = await Chunk.find(filter).select({ _id: 1, embedding: 1 }).lean();
    return rows
      .filter((r) => r.embedding?.length)
      .map((r) => ({ id: r._id.toString(), score: cosineSimilarity(vector, r.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  },

  async deleteDocument() {
    // vectors live on the Chunk docs, which the caller deletes
  },
};
