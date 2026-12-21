import mongoose from 'mongoose';

const recipientResultSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
    },
    messageId: {
      type: String,
      default: '',
    },
    detail: {
      type: String,
      default: '',
      maxlength: 500,
    },
    error: {
      type: String,
      default: '',
      maxlength: 500,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const emailCampaignSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    rawCommand: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    jobRole: {
      type: String,
      default: '',
      maxlength: 120,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    body: {
      type: String,
      required: true,
      maxlength: 12000,
    },
    cvProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CvProfile',
      default: null,
    },
    cvOriginalName: {
      type: String,
      default: '',
    },
    cvSizeBytes: {
      type: Number,
      default: 0,
    },
    provider: {
      type: String,
      enum: ['smtp', 'gmail_api'],
      default: 'smtp',
    },
    totalRecipients: {
      type: Number,
      default: 0,
    },
    sentCount: {
      type: Number,
      default: 0,
    },
    failedCount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'partial', 'failed'],
      default: 'pending',
    },
    recipients: {
      type: [recipientResultSchema],
      default: [],
    },
    errorMessage: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  { timestamps: true }
);

emailCampaignSchema.index({ userId: 1, createdAt: -1 });

const EmailCampaign = mongoose.model('EmailCampaign', emailCampaignSchema);
export default EmailCampaign;
