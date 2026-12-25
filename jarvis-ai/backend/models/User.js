import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const assistantSettingsSchema = new mongoose.Schema(
  {
    personality: {
      type: String,
      enum: ['professional', 'friendly', 'concise', 'technical', 'mentor'],
      default: 'professional',
    },
    voiceEnabled: {
      type: Boolean,
      default: true,
    },
    voiceName: {
      type: String,
      default: '',
      trim: true,
    },
    voiceRate: {
      type: Number,
      default: 1.0,
      min: 0.5,
      max: 2.0,
    },
    voicePitch: {
      type: Number,
      default: 1.0,
      min: 0.5,
      max: 2.0,
    },
    streamingEnabled: {
      type: Boolean,
      default: true,
    },
    autoWelcome: {
      type: Boolean,
      default: true,
    },
    continuousVoice: {
      type: Boolean,
      default: true,
    },
    phoneNotifyEnabled: {
      type: Boolean,
      default: false,
    },
    phoneNumber: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    phoneSmsCount: {
      type: Number,
      default: 3,
      min: 1,
      max: 5,
    },
    phoneVoiceCallEnabled: {
      type: Boolean,
      default: true,
    },
    phonePushSubscriptions: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    ntfyTopic: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    telegramBotToken: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    telegramChatId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    emailConfig: {
      provider: {
        type: String,
        enum: ['smtp', 'gmail_api'],
        default: 'smtp',
      },
      senderName: {
        type: String,
        default: '',
        trim: true,
        maxlength: 80,
      },
      gmailAddress: {
        type: String,
        default: '',
        trim: true,
        lowercase: true,
        maxlength: 120,
      },
      gmailAppPassword: {
        type: String,
        default: '',
        trim: true,
        maxlength: 160,
      },
      smtpHost: {
        type: String,
        default: 'smtp.gmail.com',
        trim: true,
        maxlength: 120,
      },
      smtpPort: {
        type: Number,
        default: 587,
      },
      gmailAccessToken: {
        type: String,
        default: '',
        trim: true,
        maxlength: 2048,
      },
    },
    customInstructions: {
      type: String,
      default: '',
      maxlength: 1000,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
      index: true,
    },
    password: {
      type: String,
      required: [
        function requirePasswordForLocalAuth() {
          return this.authProvider !== 'firebase';
        },
        'Password is required',
      ],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    authProvider: {
      type: String,
      enum: ['local', 'firebase'],
      default: 'local',
    },
    firebaseUid: {
      type: String,
      default: null,
      index: true,
      sparse: true,
    },
    avatar: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    preferredLanguage: {
      type: String,
      default: 'English',
      trim: true,
      maxlength: 40,
    },
    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    blockedReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    blockedAt: {
      type: Date,
      default: null,
    },
    assistantSettings: {
      type: assistantSettingsSchema,
      default: () => ({}),
    },
    aiUsage: {
      totalMessages: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
      lastActiveAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password') || !this.password) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch {
    return false;
  }
};

const User = mongoose.model('User', userSchema);
export default User;
