import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant', 'system'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: 100000,
    },
    metadata: {
      model: { type: String, default: '' },
      tokens: { type: Number, default: 0 },
      toolsUsed: { type: [String], default: [] },
      sources: [
        {
          title: String,
          url: String,
          snippet: String,
        },
      ],
      memoriesUsed: { type: Number, default: 0 },
      fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'UploadedFile', default: null },
      editedAt: { type: Date, default: null },
      regenerated: { type: Boolean, default: false },
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: 'New Conversation',
      trim: true,
      maxlength: 160,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });

const Conversation = mongoose.model('Conversation', conversationSchema);
export default Conversation;
