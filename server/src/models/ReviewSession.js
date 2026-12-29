import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const threadSchema = new mongoose.Schema(
  {
    startLine: { type: Number, required: true },
    endLine: { type: Number, required: true },
    pane: { type: String, enum: ['base', 'modified'], default: 'modified' },
    snippet: { type: String, default: '' },
    outdated: { type: Boolean, default: false },
    status: { type: String, enum: ['OPEN', 'NEEDS_CHANGE', 'RESOLVED'], default: 'OPEN' },
    comments: { type: [commentSchema], default: [] },
  },
  { _id: true, timestamps: true }
);

const sessionSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    title: { type: String, required: true, trim: true },
    language: { type: String, default: 'javascript' },
    baseCode: { type: String, default: '' },
    modifiedCode: { type: String, default: '' },
    threads: { type: [threadSchema], default: [] },
    adrDraft: { type: String, default: '' },
  },
  { timestamps: true }
);

export default mongoose.model('ReviewSession', sessionSchema);
