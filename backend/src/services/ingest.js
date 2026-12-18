import { env } from '../config/env.js';
import { Chunk } from '../models/Chunk.js';
import { DocumentModel } from '../models/Document.js';
import { chunkPages } from './chunker.js';
import { embedTexts } from './embeddings.js';
import { vectorStore } from './vectorStore/index.js';

/**
 * Background half of the pipeline: chunk -> store chunk text (Mongo) ->
 * embed -> upsert vectors. The upload request already extracted the pages
 * synchronously, so bad PDFs were rejected before we got here.
 */
export async function ingestDocument(doc, pages) {
  const userId = doc.user;
  try {
    const pieces = chunkPages(pages, { chunkSize: env.CHUNK_SIZE, overlap: env.CHUNK_OVERLAP });
    if (!pieces.length) {
      throw new Error('No selectable text found. Scanned/image-only PDFs are not supported.');
    }

    const saved = await Chunk.insertMany(
      pieces.map((p) => ({ user: userId, document: doc._id, index: p.index, page: p.page, text: p.text })),
    );
    const vectors = await embedTexts(saved.map((c) => c.text));
    await vectorStore.upsert(
      userId,
      doc._id,
      saved.map((c, i) => ({ id: c._id.toString(), vector: vectors[i], page: c.page })),
    );

    await DocumentModel.updateOne(
      { _id: doc._id, user: userId },
      { status: 'ready', chunkCount: saved.length, error: '' },
    );
  } catch (err) {
    console.error(`Ingestion failed for document ${doc._id}:`, err.message);
    await removeDocumentData(userId, doc._id).catch(() => {});
    await DocumentModel.updateOne(
      { _id: doc._id, user: userId },
      { status: 'failed', error: friendly(err) },
    );
  }
}

export async function removeDocumentData(userId, documentId) {
  await vectorStore.deleteDocument(userId, documentId).catch((e) => console.error('Vector delete failed:', e.message));
  await Chunk.deleteMany({ user: userId, document: documentId });
}

function friendly(err) {
  if (err.status === 503) return err.message;
  if (/api key|401|unauthorized/i.test(err.message)) return 'Embedding service rejected the request (check API key).';
  return err.message?.slice(0, 300) || 'Processing failed';
}
