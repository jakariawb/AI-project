import mongoose from 'mongoose';

const memorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    memoryType: {
      type: String,
      enum: ['identity', 'preference', 'goal', 'project', 'interest', 'instruction', 'general'],
      default: 'general',
      index: true,
    },
    content: {
      type: String,
      required: [true, 'Memory content is required'],
      trim: true,
      maxlength: [1000, 'Memory content cannot exceed 1000 characters'],
    },
    tags: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

memorySchema.index({ userId: 1, updatedAt: -1 });
memorySchema.index({ content: 'text', tags: 'text' });

const Memory = mongoose.model('Memory', memorySchema);
export default Memory;
