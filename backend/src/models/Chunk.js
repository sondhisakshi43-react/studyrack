import mongoose from 'mongoose';

/**
 * Chunk text + citation metadata always lives in MongoDB (source of truth for
 * citations, flashcard/quiz generation and re-indexing). The embedding vector is
 * only stored here when VECTOR_STORE=mongo; with Pinecone/Chroma it lives there.
 */
const chunkSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
    index: { type: Number, required: true },
    page: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], default: undefined, select: false },
  },
  { timestamps: false },
);

chunkSchema.index({ user: 1, document: 1, index: 1 });

export const Chunk = mongoose.model('Chunk', chunkSchema);
