import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';
import Memory from '../models/Memory.js';
import Task from '../models/Task.js';
import Note from '../models/Note.js';
import UploadedFile from '../models/UploadedFile.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import env from '../config/env.js';
import { isValidObjectId } from '../utils/validators.js';
import { removeStoredFile } from '../services/fileService.js';
import { getCookieOptions } from '../middleware/authMiddleware.js';
import {
  sendPhoneAlarmNotification,
  isTwilioConfigured,
  buildAlarmMessages,
  BANGLA_TASK_READY_VOICE,
} from '../services/alarmSchedulerService.js';
import {
  registerPhoneClient,
  pushAlarmToPhoneClients,
  getConnectedPhoneCount,
  getLanIpv4Addresses,
} from '../services/phoneHubService.js';
import { synthesizeSpeechBuffer } from '../services/ttsService.js';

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
    if (assistantSettings.phoneNotifyEnabled !== undefined) {
      user.assistantSettings.phoneNotifyEnabled = Boolean(assistantSettings.phoneNotifyEnabled);
    }
    if (assistantSettings.phoneNumber !== undefined) {
      user.assistantSettings.phoneNumber = String(assistantSettings.phoneNumber).trim().slice(0, 30);
    }
    if (assistantSettings.phoneSmsCount !== undefined) {
      const cnt = Number(assistantSettings.phoneSmsCount);
      if (!Number.isNaN(cnt)) {
        user.assistantSettings.phoneSmsCount = Math.min(5, Math.max(1, Math.round(cnt)));
      }
    }
    if (assistantSettings.phoneVoiceCallEnabled !== undefined) {
      user.assistantSettings.phoneVoiceCallEnabled = Boolean(assistantSettings.phoneVoiceCallEnabled);
    }
    if (assistantSettings.ntfyTopic !== undefined) {
      user.assistantSettings.ntfyTopic = String(assistantSettings.ntfyTopic)
        .trim()
        .replace(/^https?:\/\/ntfy\.sh\//i, '')
        .slice(0, 120);
    }
    if (assistantSettings.telegramBotToken !== undefined) {
      user.assistantSettings.telegramBotToken = String(assistantSettings.telegramBotToken)
        .trim()
        .slice(0, 160);
    }
    if (assistantSettings.telegramChatId !== undefined) {
      user.assistantSettings.telegramChatId = String(assistantSettings.telegramChatId)
        .trim()
        .slice(0, 80);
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

export const testPhoneAlarm = asyncHandler(async (req, res) => {
  const settings = req.user.assistantSettings || {};
  const phoneNumber = req.body?.phoneNumber ?? settings.phoneNumber ?? '';
  const phoneSmsCount = req.body?.phoneSmsCount ?? settings.phoneSmsCount ?? 3;
  const phoneVoiceCallEnabled =
    req.body?.phoneVoiceCallEnabled ?? settings.phoneVoiceCallEnabled !== false;
  const ntfyTopic = req.body?.ntfyTopic ?? settings.ntfyTopic ?? '';
  const telegramBotToken = req.body?.telegramBotToken ?? settings.telegramBotToken ?? '';
  const telegramChatId = req.body?.telegramChatId ?? settings.telegramChatId ?? '';

  const messages = buildAlarmMessages({
    title: 'টেস্ট টাস্ক অ্যালার্ম',
    body: `হ্যালো ${req.user.name}, আপনার ফোন ও ল্যাপটপ অ্যালার্ম সিস্টেম সঠিকভাবে সংযুক্ত।`,
    itemType: 'task',
    reminderAt: new Date(),
    count: phoneSmsCount,
  });

  const pushedPhones = pushAlarmToPhoneClients(req.user._id, {
    id: `test-${Date.now()}`,
    itemType: 'task',
    title: 'টেস্ট টাস্ক অ্যালার্ম',
    description: `হ্যালো ${req.user.name}, আপনার ফোন অ্যালার্ম সিস্টেম কাজ করছে!`,
    reminderAt: new Date().toISOString(),
    alarmRepeat: 'none',
    voiceText: BANGLA_TASK_READY_VOICE,
    messages,
    isTest: true,
  });

  const hasExternal =
    Boolean(String(phoneNumber).trim() && isTwilioConfigured()) ||
    Boolean(String(ntfyTopic).trim()) ||
    Boolean(String(telegramBotToken).trim() && String(telegramChatId).trim());

  if (pushedPhones === 0 && !hasExternal) {
    throw new ApiError(
      400,
      'ফোনে কানেক্ট করতে আপনার ফোনের ব্রাউজারে Phone Link খুলুন অথবা Twilio/ntfy/Telegram সেটআপ করুন।'
    );
  }

  let result = { smsSent: 0, voiceCall: false, ntfy: false, telegram: false, errors: [] };
  if (hasExternal) {
    result = await sendPhoneAlarmNotification({
      title: 'টেস্ট টাস্ক অ্যালার্ম',
      body: `হ্যালো ${req.user.name}, আপনার ফোনের অ্যালার্ম সিস্টেম সঠিকভাবে কাজ করছে!`,
      itemType: 'task',
      reminderAt: new Date(),
      phoneNumber,
      phoneSmsCount,
      phoneVoiceCallEnabled,
      ntfyTopic,
      telegramBotToken,
      telegramChatId,
    });
  }

  const externalSent = result.smsSent > 0 || result.voiceCall || result.ntfy || result.telegram;
  if (pushedPhones === 0 && !externalSent) {
    throw new ApiError(
      502,
      `Phone alarm failed: ${result.errors.join(', ') || 'No connected phone or active gateway'}`
    );
  }

  res.json({
    success: true,
    pushedPhones,
    result,
    message:
      pushedPhones > 0
        ? `Phone browser (${pushedPhones}) ও অ্যালার্ম টেস্ট পাঠানো হয়েছে!`
        : 'Test phone alarm message & voice sent!',
  });
});

const verifyPhoneCompanionToken = async (token) => {
  if (!token || !env.jwtSecret) {
    throw new ApiError(401, 'Phone companion token is required.');
  }
  let decoded;
  try {
    decoded = jwt.verify(String(token), env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired phone companion link.');
  }
  const user = await User.findById(decoded.userId).select('-password');
  if (!user) {
    throw new ApiError(401, 'User account not found.');
  }
  return user;
};

export const getPhoneCompanionLink = asyncHandler(async (req, res) => {
  if (!env.jwtSecret) {
    throw new ApiError(500, 'JWT_SECRET is not configured.');
  }
  const token = jwt.sign({ userId: req.user._id, scope: 'phone-companion' }, env.jwtSecret, {
    expiresIn: '30d',
  });
  const lanIps = getLanIpv4Addresses();
  const port = env.port;
  const urls = lanIps.map((ip) => `http://${ip}:${port}/phone-alarm?token=${encodeURIComponent(token)}`);
  const localUrl = `http://localhost:${port}/phone-alarm?token=${encodeURIComponent(token)}`;

  res.json({
    success: true,
    token,
    urls: urls.length > 0 ? urls : [localUrl],
    localUrl,
    connectedCount: getConnectedPhoneCount(req.user._id),
    twilioConfigured: isTwilioConfigured(),
  });
});

export const phoneAlarmStream = async (req, res, next) => {
  try {
    const user = await verifyPhoneCompanionToken(req.query.token);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const unregister = registerPhoneClient(user._id, res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        userName: user.name,
        connectedCount: getConnectedPhoneCount(user._id),
      })}\n\n`
    );

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(`event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unregister();
    });
  } catch (err) {
    next(err);
  }
};

export const phoneAlarmTts = asyncHandler(async (req, res) => {
  const token = req.body?.token || req.query?.token;
  await verifyPhoneCompanionToken(token);

  const text = req.body?.text || BANGLA_TASK_READY_VOICE;
  const { buffer, contentType } = await synthesizeSpeechBuffer(String(text), 'bn');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

export const phoneAlarmAction = asyncHandler(async (req, res) => {
  const { token, itemType = 'task', id, action, minutes = 5 } = req.body || {};
  const user = await verifyPhoneCompanionToken(token);

  if (!id || String(id).startsWith('test-')) {
    return res.json({ success: true, message: 'Test alarm updated.' });
  }
  if (!isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid item ID.');
  }

  const Model = itemType === 'note' ? Note : Task;
  if (action === 'snooze') {
    const nextTime = new Date(Date.now() + Math.max(1, Number(minutes) || 5) * 60 * 1000);
    await Model.findOneAndUpdate(
      { _id: id, userId: user._id },
      { reminderAt: nextTime, alarmEnabled: true, alarmTriggeredAt: null, phoneNotifiedAt: null }
    );
  } else if (action === 'complete' && itemType === 'task') {
    await Task.findOneAndUpdate(
      { _id: id, userId: user._id },
      { status: 'completed', alarmEnabled: false, alarmTriggeredAt: new Date() }
    );
  } else {
    await Model.findOneAndUpdate(
      { _id: id, userId: user._id },
      { alarmEnabled: false, alarmTriggeredAt: new Date() }
    );
  }

  res.json({ success: true });
});
