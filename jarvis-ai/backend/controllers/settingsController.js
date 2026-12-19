import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import Memory from '../models/Memory.js';
import Task from '../models/Task.js';
import Note from '../models/Note.js';
import UploadedFile from '../models/UploadedFile.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { removeStoredFile } from '../services/fileService.js';
import { getCookieOptions } from '../middleware/authMiddleware.js';

export const getSettings = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('-password').lean();
  res.json({
    success: true,
    settings: {
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      preferredLanguage: user.preferredLanguage,
      assistantSettings: user.assistantSettings,
      aiUsage: user.aiUsage,
    },
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const { name, avatar, preferredLanguage, assistantSettings } = req.body;
  const user = await User.findById(req.user._id);

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (cleanName.length < 2) {
      throw new ApiError(400, 'Name must be at least 2 characters.');
    }
    user.name = cleanName;
  }

  if (avatar !== undefined) {
    user.avatar = String(avatar).trim().slice(0, 500);
  }

  if (preferredLanguage !== undefined) {
    user.preferredLanguage = String(preferredLanguage).trim().slice(0, 40) || 'English';
  }

  if (assistantSettings && typeof assistantSettings === 'object') {
    const allowedPersonalities = ['professional', 'friendly', 'concise', 'technical', 'mentor'];
    if (
      assistantSettings.personality &&
      allowedPersonalities.includes(assistantSettings.personality)
    ) {
      user.assistantSettings.personality = assistantSettings.personality;
    }
    if (assistantSettings.voiceEnabled !== undefined) {
      user.assistantSettings.voiceEnabled = Boolean(assistantSettings.voiceEnabled);
    }
    if (assistantSettings.voiceName !== undefined) {
      user.assistantSettings.voiceName = String(assistantSettings.voiceName).trim();
    }
    if (assistantSettings.voiceRate !== undefined) {
      const rate = Number(assistantSettings.voiceRate);
      if (!Number.isNaN(rate)) {
        user.assistantSettings.voiceRate = Math.min(2, Math.max(0.5, rate));
      }
    }
    if (assistantSettings.voicePitch !== undefined) {
      const pitch = Number(assistantSettings.voicePitch);
      if (!Number.isNaN(pitch)) {
        user.assistantSettings.voicePitch = Math.min(2, Math.max(0.5, pitch));
      }
    }
    if (assistantSettings.streamingEnabled !== undefined) {
      user.assistantSettings.streamingEnabled = Boolean(assistantSettings.streamingEnabled);
    }
    if (assistantSettings.autoWelcome !== undefined) {
      user.assistantSettings.autoWelcome = Boolean(assistantSettings.autoWelcome);
    }
    if (assistantSettings.continuousVoice !== undefined) {
      user.assistantSettings.continuousVoice = Boolean(assistantSettings.continuousVoice);
    }
    if (assistantSettings.customInstructions !== undefined) {
      user.assistantSettings.customInstructions = String(assistantSettings.customInstructions).slice(0, 1000);
    }
  }

  await user.save();

  res.json({
    success: true,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      preferredLanguage: user.preferredLanguage,
      assistantSettings: user.assistantSettings,
      aiUsage: user.aiUsage,
    },
  });
});

export const clearPersonalData = asyncHandler(async (req, res) => {
  const { scope = 'all', confirm } = req.body;
  if (confirm !== true) {
    throw new ApiError(400, 'Explicit confirmation is required before clearing personal data.');
  }

  const userId = req.user._id;
  const cleared = [];

  if (scope === 'conversations' || scope === 'all') {
    await Conversation.deleteMany({ userId });
    cleared.push('conversations');
  }
  if (scope === 'memories' || scope === 'all') {
    await Memory.deleteMany({ userId });
    cleared.push('memories');
  }
  if (scope === 'tasks' || scope === 'all') {
    await Task.deleteMany({ userId });
    cleared.push('tasks');
  }
  if (scope === 'notes' || scope === 'all') {
    await Note.deleteMany({ userId });
    cleared.push('notes');
  }
  if (scope === 'files' || scope === 'all') {
    const files = await UploadedFile.find({ userId }).lean();
    for (const f of files) {
      await removeStoredFile(f.storedName);
    }
    await UploadedFile.deleteMany({ userId });
    cleared.push('files');
  }

  res.json({
    success: true,
    message: `Cleared: ${cleared.join(', ')}.`,
    cleared,
  });
});

export const deleteAccount = asyncHandler(async (req, res) => {
  const { password, confirmText } = req.body;
  if (confirmText !== 'DELETE') {
    throw new ApiError(400, 'Please type DELETE to confirm account deletion.');
  }
  if (!password) {
    throw new ApiError(400, 'Password is required to delete your account.');
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Incorrect password.');
  }

  const files = await UploadedFile.find({ userId: user._id }).lean();
  for (const f of files) {
    await removeStoredFile(f.storedName);
  }

  await Promise.all([
    Conversation.deleteMany({ userId: user._id }),
    Memory.deleteMany({ userId: user._id }),
    Task.deleteMany({ userId: user._id }),
    Note.deleteMany({ userId: user._id }),
    UploadedFile.deleteMany({ userId: user._id }),
    User.deleteOne({ _id: user._id }),
  ]);

  res.clearCookie('jarvis_token', { ...getCookieOptions(), maxAge: 0 });
  res.json({ success: true, message: 'Account and all personal data permanently deleted.' });
});
