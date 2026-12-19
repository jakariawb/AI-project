import mongoose from 'mongoose';

const noteSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Note title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    content: {
      type: String,
      required: [true, 'Note content is required'],
      maxlength: [20000, 'Note content cannot exceed 20000 characters'],
    },
    tags: {
      type: [String],
      default: [],
    },
    pinned: {
      type: Boolean,
      default: false,
    },
    reminderAt: {
      type: Date,
      default: null,
    },
    alarmEnabled: {
      type: Boolean,
      default: false,
    },
    alarmRepeat: {
      type: String,
      enum: ['none', 'daily', 'weekdays'],
      default: 'none',
    },
    alarmTriggeredAt: {
      type: Date,
      default: null,
    },
    phoneNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

noteSchema.index({ userId: 1, pinned: -1, updatedAt: -1 });
noteSchema.index({ title: 'text', content: 'text', tags: 'text' });

const Note = mongoose.model('Note', noteSchema);
export default Note;
