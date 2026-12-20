import mongoose from 'mongoose';

const phoneMessageLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    recipientName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    rawCommand: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    messageText: {
      type: String,
      required: true,
      maxlength: 2000,
    },
    mode: {
      type: String,
      enum: ['text', 'voice'],
      default: 'text',
    },
    audioSource: {
      type: String,
      enum: ['none', 'tts', 'recorded'],
      default: 'none',
    },
    channel: {
      type: String,
      enum: ['phone_link', 'telegram', 'ntfy', 'sms', 'whatsapp'],
      required: true,
    },
    language: {
      type: String,
      default: 'auto',
      maxlength: 16,
    },
    audioFileName: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'delivered', 'failed'],
      default: 'pending',
    },
    deliveryDetail: {
      type: String,
      default: '',
      maxlength: 500,
    },
    errorMessage: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  { timestamps: true }
);

phoneMessageLogSchema.index({ userId: 1, createdAt: -1 });

const PhoneMessageLog = mongoose.model('PhoneMessageLog', phoneMessageLogSchema);
export default PhoneMessageLog;
