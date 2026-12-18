import mongoose from 'mongoose';

const uploadedFileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    storedName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
    },
    extractedText: {
      type: String,
      default: '',
    },
    summary: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

uploadedFileSchema.index({ userId: 1, createdAt: -1 });

const UploadedFile = mongoose.model('UploadedFile', uploadedFileSchema);
export default UploadedFile;
