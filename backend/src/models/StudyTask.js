import mongoose from 'mongoose';

const studyTaskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 2000 },
    date: { type: Date, required: true },
    durationMinutes: { type: Number, default: 60, min: 5, max: 600 },
    topic: { type: String, default: '' },
    type: { type: String, enum: ['study', 'revision', 'practice', 'mock-test'], default: 'study' },
    status: { type: String, enum: ['pending', 'done', 'skipped'], default: 'pending' },
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    createdBy: { type: String, enum: ['user', 'agent'], default: 'user' },
  },
  { timestamps: true },
);

studyTaskSchema.index({ user: 1, date: 1 });

studyTaskSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    title: this.title,
    description: this.description,
    date: this.date,
    durationMinutes: this.durationMinutes,
    topic: this.topic,
    type: this.type,
    status: this.status,
    document: this.document ? this.document.toString() : null,
    createdBy: this.createdBy,
    updatedAt: this.updatedAt,
  };
};

export const StudyTask = mongoose.model('StudyTask', studyTaskSchema);
