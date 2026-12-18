import { ChromaClient } from 'chromadb';
import { env } from '../../config/env.js';

/**
 * Local vector store (run `chroma run` or the chromadb Docker image).
 * One collection; every record carries userId metadata and every query
 * filters on it.
 */
let collectionPromise = null;

function getCollection() {
  if (!collectionPromise) {
    const url = new URL(env.CHROMA_URL);
    const client = new ChromaClient({
      host: url.hostname,
      port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
      ssl: url.protocol === 'https:',
    });
    collectionPromise = client
      .getOrCreateCollection({
        name: env.CHROMA_COLLECTION,
        embeddingFunction: null, // we always supply our own OpenAI embeddings
        metadata: { 'hnsw:space': 'cosine' },
      })
      .catch((err) => {
        collectionPromise = null;
        throw err;
      });
  }
  return collectionPromise;
}

export const chromaStore = {
  async upsert(userId, documentId, items) {
    const col = await getCollection();
    for (let i = 0; i < items.length; i += 100) {
      const batch = items.slice(i, i + 100);
      await col.upsert({
        ids: batch.map((b) => b.id),
        embeddings: batch.map((b) => b.vector),
        metadatas: batch.map((b) => ({
          userId: userId.toString(),
          documentId: documentId.toString(),
          page: b.page,
        })),
      });
    }
  },

  async query(userId, vector, { topK, documentId }) {
    const col = await getCollection();
    const where = documentId
      ? { $and: [{ userId: userId.toString() }, { documentId: documentId.toString() }] }
      : { userId: userId.toString() };
    const res = await col.query({ queryEmbeddings: [vector], nResults: topK, where });
    const ids = res.ids?.[0] || [];
    const distances = res.distances?.[0] || [];
    // cosine distance -> similarity
    return ids.map((id, i) => ({ id, score: 1 - (distances[i] ?? 1) }));
  },

  async deleteDocument(userId, documentId) {
    const col = await getCollection();
    await col.delete({
      where: { $and: [{ userId: userId.toString() }, { documentId: documentId.toString() }] },
    });
  },
};
