import mongoose from 'mongoose';

const cvProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedFileName: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      default: 'application/pdf',
    },
    sizeBytes: {
      type: Number,
      default: 0,
    },
    extractedSummary: {
      type: String,
      default: '',
      maxlength: 4000,
    },
    isDefault: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

cvProfileSchema.index({ userId: 1, createdAt: -1 });

const CvProfile = mongoose.model('CvProfile', cvProfileSchema);
export default CvProfile;
