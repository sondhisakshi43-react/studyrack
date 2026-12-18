import { embed, embedMany } from 'ai';
import { embeddingOptions, models } from './ai.js';

const BATCH = 100;

/** Embeds chunk texts in batches (one API call per 100 chunks). */
export async function embedTexts(texts) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const { embeddings } = await embedMany({
      model: models.embedding(),
      values: texts.slice(i, i + BATCH),
      providerOptions: embeddingOptions('document'),
      maxRetries: 2,
    });
    vectors.push(...embeddings);
  }
  return vectors;
}

export async function embedQuery(text) {
  const { embedding } = await embed({ model: models.embedding(), value: text, providerOptions: embeddingOptions('query'), maxRetries: 2 });
  return embedding;
}

export function cosineSimilarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
