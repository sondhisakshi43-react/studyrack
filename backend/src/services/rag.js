import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Chunk } from '../models/Chunk.js';
import { embedQuery } from './embeddings.js';
import { vectorStore } from './vectorStore/index.js';

const STOPWORDS = new Set(
  ('a an and are as at be by can do does for from how i in is it its me my of on or the this that to was what when where which who why will with ' +
    'about explain tell give list define describe please you your')
    .split(' '),
);

const terms = (text) =>
  [...new Set(text.toLowerCase().match(/[a-z0-9]+/g) || [])].filter((t) => t.length > 2 && !STOPWORDS.has(t));

/** Fraction of the query's meaningful terms that literally appear in the chunk. */
function keywordScore(queryTerms, text) {
  if (!queryTerms.length) return 0;
  const lower = text.toLowerCase();
  return queryTerms.filter((t) => lower.includes(t)).length / queryTerms.length;
}

/**
 * Hybrid retrieval:
 *  1. dense search in the vector store (over-fetch 3x topK, scoped to the user and optionally one document)
 *  2. load chunk text from Mongo — filtered by user again (defence in depth)
 *  3. drop anything below MIN_RELEVANCE (this is what powers the honest fallback)
 *  4. re-rank with 0.8 * vector score + 0.2 * keyword overlap
 * @returns {Promise<Array<{ n, chunkId, documentId, documentTitle, page, text, score }>>}
 */
export async function retrieve(userId, query, { documentId = null, topK = env.RETRIEVAL_TOP_K } = {}) {
  const vector = await embedQuery(query);
  const hits = await vectorStore.query(userId, vector, { topK: topK * 3, documentId });
  const scoreById = new Map(hits.map((h) => [h.id, h.score]));
  const ids = hits.map((h) => h.id).filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return [];

  const chunks = await Chunk.find({ _id: { $in: ids }, user: userId })
    .populate('document', 'title status')
    .lean();

  const qTerms = terms(query);
  return chunks
    .filter((c) => c.document && c.document.status === 'ready')
    .map((c) => {
      const vectorScore = scoreById.get(c._id.toString()) ?? 0;
      return {
        chunkId: c._id.toString(),
        documentId: c.document._id.toString(),
        documentTitle: c.document.title,
        page: c.page,
        text: c.text,
        vectorScore,
        score: 0.8 * vectorScore + 0.2 * keywordScore(qTerms, c.text),
      };
    })
    .filter((c) => c.vectorScore >= env.MIN_RELEVANCE)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((c, i) => ({ ...c, n: i + 1 }));
}

/** Numbered source block that goes into the system prompt. */
export function formatSources(chunks) {
  return chunks
    .map((c) => `[${c.n}] (${c.documentTitle}, page ${c.page})\n${c.text}`)
    .join('\n\n---\n\n');
}

/** What the client gets for rendering citations (short snippet, no full text). */
export function toCitations(chunks) {
  return chunks.map((c) => ({
    n: c.n,
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    page: c.page,
    snippet: c.text.length > 220 ? `${c.text.slice(0, 220)}…` : c.text,
    score: Math.round(c.score * 100) / 100,
  }));
}

/**
 * Material for flashcard/quiz generation.
 * With a topic -> retrieval (only relevant chunks). Without -> evenly spaced
 * sample of the document so the whole document is covered, capped by maxChars
 * to control tokens.
 */
export async function gatherMaterial(userId, { documentId = null, topic = '', maxChars = 12000 }) {
  if (topic) {
    const chunks = await retrieve(userId, topic, { documentId, topK: 8 });
    return chunks.map((c) => ({ page: c.page, documentTitle: c.documentTitle, text: c.text }));
  }

  const filter = { user: userId };
  if (documentId) filter.document = documentId;
  const all = await Chunk.find(filter).sort({ document: 1, index: 1 }).populate('document', 'title status').lean();
  const ready = all.filter((c) => c.document?.status === 'ready');
  if (!ready.length) return [];

  const avg = ready.reduce((s, c) => s + c.text.length, 0) / ready.length;
  const want = Math.max(1, Math.min(ready.length, Math.floor(maxChars / avg)));
  const step = ready.length / want;
  const picked = [];
  for (let i = 0; i < want; i++) picked.push(ready[Math.floor(i * step)]);
  return picked.map((c) => ({ page: c.page, documentTitle: c.document.title, text: c.text }));
}

export function formatMaterial(material) {
  return material.map((m) => `(${m.documentTitle}, page ${m.page})\n${m.text}`).join('\n\n---\n\n');
}
