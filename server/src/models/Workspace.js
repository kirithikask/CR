import mongoose from 'mongoose';

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['OWNER', 'REVIEWER', 'VIEWER'], default: 'VIEWER' },
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: { type: [memberSchema], default: [] },
    dailyTokenLimit: { type: Number, default: 50000 },
    tokensUsedToday: { type: Number, default: 0 },
    tokensResetAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.model('Workspace', workspaceSchema);
