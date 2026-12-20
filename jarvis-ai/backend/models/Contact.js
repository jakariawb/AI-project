import mongoose from 'mongoose';

const contactSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Contact name is required'],
      trim: true,
      maxlength: 80,
    },
    aliases: {
      type: [String],
      default: [],
    },
    phoneNumber: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    telegramChatId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    ntfyTopic: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    preferredChannel: {
      type: String,
      enum: ['auto', 'phone_link', 'telegram', 'ntfy', 'sms', 'whatsapp'],
      default: 'auto',
    },
    isSelfPhone: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

contactSchema.index({ userId: 1, name: 1 });

const Contact = mongoose.model('Contact', contactSchema);
export default Contact;
