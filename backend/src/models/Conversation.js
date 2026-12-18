import mongoose from 'mongoose';

/**
 * Stores AI SDK UIMessage[] as-is so a conversation can be reloaded into useChat.
 * kind = 'chat' (document Q&A) | 'agent' (study plan agent)
 */
const conversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['chat', 'agent'], default: 'chat', index: true },
    title: { type: String, default: 'New conversation', maxlength: 120 },
    // null = chat across all documents
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    messages: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true, minimize: false },
);

export const Conversation = mongoose.model('Conversation', conversationSchema);
