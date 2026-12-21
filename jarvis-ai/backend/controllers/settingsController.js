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
  updatePhoneClientStatus,
  getConnectedPhones,
  pushAlarmToPhoneClients,
  pushEventToPhoneClients,
  getConnectedPhoneCount,
  getLanIpv4Addresses,
} from '../services/phoneHubService.js';
import { synthesizeSpeechBuffer } from '../services/ttsService.js';
import { transcribeAudioBuffer } from '../services/sttService.js';
import { generateAssistantReply } from '../services/aiService.js';
import { getVapidPublicKey, sendWebPushToUser } from '../services/webPushService.js';

export const getSettings = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('-password').lean();
  const safeAssistantSettings = { ...(user.assistantSettings || {}) };
  if (safeAssistantSettings.emailConfig) {
    safeAssistantSettings.emailConfig = {
      provider: safeAssistantSettings.emailConfig.provider || 'smtp',
      senderName: safeAssistantSettings.emailConfig.senderName || '',
      gmailAddress: safeAssistantSettings.emailConfig.gmailAddress || '',
      smtpHost: safeAssistantSettings.emailConfig.smtpHost || 'smtp.gmail.com',
      smtpPort: safeAssistantSettings.emailConfig.smtpPort || 587,
      hasAppPassword: Boolean(safeAssistantSettings.emailConfig.gmailAppPassword),
      hasAccessToken: Boolean(safeAssistantSettings.emailConfig.gmailAccessToken),
    };
  }
  res.json({
    success: true,
    settings: {
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      preferredLanguage: user.preferredLanguage,
      assistantSettings: safeAssistantSettings,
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

  const webPushTest = await sendWebPushToUser(req.user._id, {
    type: 'alarm',
    id: `test-${Date.now()}`,
    title: '⏰ টেস্ট টাস্ক অ্যালার্ম',
    body: BANGLA_TASK_READY_VOICE,
    messages,
    voiceText: BANGLA_TASK_READY_VOICE,
  }).catch(() => ({ sent: 0 }));

  const hasExternal =
    Boolean(String(phoneNumber).trim() && isTwilioConfigured()) ||
    Boolean(String(ntfyTopic).trim()) ||
    Boolean(String(telegramBotToken).trim() && String(telegramChatId).trim());

  if (pushedPhones === 0 && webPushTest.sent === 0 && !hasExternal) {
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
  if (pushedPhones === 0 && webPushTest.sent === 0 && !externalSent) {
    throw new ApiError(
      502,
      `Phone alarm failed: ${result.errors.join(', ') || 'No connected phone or active gateway'}`
    );
  }

  res.json({
    success: true,
    pushedPhones,
    webPushSent: webPushTest.sent,
    result,
    message:
      pushedPhones > 0 || webPushTest.sent > 0
        ? `Phone (${pushedPhones} live, ${webPushTest.sent} background push) ও অ্যালার্ম পাঠানো হয়েছে!`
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
    connectedPhones: getConnectedPhones(req.user._id),
    pushSubscribersCount: req.user.assistantSettings?.phonePushSubscriptions?.length || 0,
    twilioConfigured: isTwilioConfigured(),
  });
});

export const sendPhoneCommand = asyncHandler(async (req, res) => {
  const { action = 'ring', message = '' } = req.body || {};
  const count = getConnectedPhoneCount(req.user._id);
  const pushSubsCount = req.user.assistantSettings?.phonePushSubscriptions?.length || 0;
  if (count === 0 && pushSubsCount === 0) {
    throw new ApiError(400, 'কোনো ফোন এই মুহূর্তে Phone Alarm Link-এ কানেক্টেড বা সাবস্ক্রাইব করা নেই।');
  }

  if (action === 'stop') {
    const delivered = pushEventToPhoneClients(req.user._id, 'stop-alarm', { ts: Date.now() });
    return res.json({ success: true, delivered, message: 'Phone alarm stopped.' });
  }

  if (action === 'vibrate') {
    const delivered = pushEventToPhoneClients(req.user._id, 'vibrate', { ts: Date.now() });
    return res.json({ success: true, delivered, message: `Vibrated ${delivered} connected phone(s).` });
  }

  if (action === 'chime') {
    const delivered = pushEventToPhoneClients(req.user._id, 'chime', { ts: Date.now() });
    return res.json({ success: true, delivered, message: `Played chime on ${delivered} connected phone(s).` });
  }

  if (action === 'wake-lock') {
    const delivered = pushEventToPhoneClients(req.user._id, 'wake-lock', {
      enabled: req.body?.enabled !== false,
      ts: Date.now(),
    });
    return res.json({ success: true, delivered, message: `Updated screen awake mode on ${delivered} phone(s).` });
  }

  if (action === 'sync-status') {
    const delivered = pushEventToPhoneClients(req.user._id, 'sync-status', { ts: Date.now() });
    return res.json({
      success: true,
      delivered,
      connectedPhones: getConnectedPhones(req.user._id),
      message: `Requested live status from ${delivered} phone(s).`,
    });
  }

  if (action === 'start-mic') {
    const delivered = pushEventToPhoneClients(req.user._id, 'start-mic', { ts: Date.now() });
    return res.json({ success: true, delivered, message: `Triggered mic on ${delivered} phone(s).` });
  }

  if (action === 'get-location') {
    const delivered = pushEventToPhoneClients(req.user._id, 'get-location', { ts: Date.now() });
    return res.json({ success: true, delivered, message: `Requested GPS location from ${delivered} phone(s).` });
  }

  if (action === 'torch') {
    const enabled = req.body?.enabled !== false;
    const delivered = pushEventToPhoneClients(req.user._id, 'torch', { enabled, ts: Date.now() });
    return res.json({
      success: true,
      delivered,
      message: `Flashlight ${enabled ? 'ON' : 'OFF'} command sent to ${delivered} phone(s).`,
    });
  }

  if (action === 'capture-photo') {
    const delivered = pushEventToPhoneClients(req.user._id, 'capture-photo', { ts: Date.now() });
    return res.json({ success: true, delivered, message: `Requested camera snapshot from ${delivered} phone(s).` });
  }

  if (action === 'set-volume') {
    const volume = Math.min(100, Math.max(0, Number(req.body?.volume ?? 100)));
    const delivered = pushEventToPhoneClients(req.user._id, 'set-volume', { volume, ts: Date.now() });
    return res.json({ success: true, delivered, message: `Phone volume set to ${volume}%.` });
  }

  if (action === 'clipboard') {
    const text = String(req.body?.text || '').trim();
    if (!text) throw new ApiError(400, 'Clipboard text is required.');
    const delivered = pushEventToPhoneClients(req.user._id, 'clipboard', { text, ts: Date.now() });
    return res.json({ success: true, delivered, message: `Sent text to ${delivered} phone clipboard(s).` });
  }

  if (action === 'open-url') {
    const url = String(req.body?.url || '').trim();
    if (!/^(https?:\/\/|tel:|mailto:)/i.test(url)) {
      throw new ApiError(400, 'URL must start with http://, https://, tel:, or mailto:');
    }
    const delivered = pushEventToPhoneClients(req.user._id, 'open-url', { url, ts: Date.now() });
    return res.json({ success: true, delivered, message: `Sent link to ${delivered} phone(s).` });
  }

  if (action === 'speak') {
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
      throw new ApiError(400, 'Message text is required.');
    }
    const delivered = pushEventToPhoneClients(req.user._id, 'speak-message', {
      id: `msg-${Date.now()}`,
      message: cleanMsg,
      voiceText: cleanMsg,
      ts: new Date().toISOString(),
    });
    const pushRes = await sendWebPushToUser(req.user._id, {
      type: 'speak',
      title: '📢 Personal Assistant Message',
      body: cleanMsg,
      voiceText: cleanMsg,
    }).catch(() => ({ sent: 0 }));
    return res.json({
      success: true,
      delivered,
      pushSent: pushRes.sent,
      message: `Sent voice message (live: ${delivered}, background push: ${pushRes.sent}).`,
    });
  }

  const ringText = String(message || '').trim() || BANGLA_TASK_READY_VOICE;
  const delivered = pushEventToPhoneClients(req.user._id, 'remote-ring', {
    id: `ring-${Date.now()}`,
    itemType: 'task',
    title: 'ল্যাপটপ থেকে ফোন অ্যালার্ম',
    description: ringText,
    reminderAt: new Date().toISOString(),
    voiceText: ringText,
    messages: [
      '📱 ল্যাপটপ থেকে রিমোট ফোন অ্যালার্ম পাঠানো হয়েছে!',
      `🗣️ ${ringText}`,
    ],
  });
  const pushRes = await sendWebPushToUser(req.user._id, {
    type: 'alarm',
    title: '⏰ ল্যাপটপ থেকে ফোন অ্যালার্ম',
    body: ringText,
    voiceText: ringText,
  }).catch(() => ({ sent: 0 }));

  res.json({
    success: true,
    delivered,
    pushSent: pushRes.sent,
    message: `Ringing phone (live: ${delivered}, background push: ${pushRes.sent}).`,
  });
});

export const getPhoneVapidKey = asyncHandler(async (req, res) => {
  await verifyPhoneCompanionToken(req.query.token);
  res.json({
    success: true,
    publicKey: getVapidPublicKey(),
  });
});

export const subscribePhonePush = asyncHandler(async (req, res) => {
  const { token, subscription, deviceName = 'Phone Browser' } = req.body || {};
  const user = await verifyPhoneCompanionToken(token);

  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new ApiError(400, 'Valid Web Push subscription is required.');
  }

  const existing = Array.isArray(user.assistantSettings?.phonePushSubscriptions)
    ? user.assistantSettings.phonePushSubscriptions
    : [];
  const filtered = existing.filter((s) => s.endpoint !== subscription.endpoint);
  filtered.push({
    endpoint: subscription.endpoint,
    keys: subscription.keys,
    deviceName: String(deviceName).slice(0, 80),
    updatedAt: new Date().toISOString(),
  });

  user.assistantSettings.phonePushSubscriptions = filtered.slice(-5);
  await user.save();

  res.json({
    success: true,
    count: user.assistantSettings.phonePushSubscriptions.length,
  });
});

export const phoneAlarmStream = async (req, res, next) => {
  try {
    const user = await verifyPhoneCompanionToken(req.query.token);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const { clientId, unregister } = registerPhoneClient(user._id, res, req.query.clientId, {
      deviceName: req.query.deviceName || 'Phone Browser',
    });

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        clientId,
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

export const phoneUpdateStatus = asyncHandler(async (req, res) => {
  const {
    token,
    clientId,
    deviceName,
    battery,
    charging,
    micReady,
    notifReady,
    location,
    lastPhoto,
    torchOn,
    volume,
  } = req.body || {};
  const user = await verifyPhoneCompanionToken(token);
  const updated = updatePhoneClientStatus(user._id, clientId, {
    deviceName,
    battery,
    charging,
    micReady,
    notifReady,
    location,
    lastPhoto,
    torchOn,
    volume,
  });
  res.json({ success: true, updated });
});

export const phoneVoiceChat = asyncHandler(async (req, res) => {
  const { token, conversationId = null, message = '' } = req.body || {};
  const user = await verifyPhoneCompanionToken(token);
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    throw new ApiError(400, 'Message cannot be empty.');
  }

  let conversation;
  if (conversationId && isValidObjectId(conversationId)) {
    conversation = await Conversation.findOne({ _id: conversationId, userId: user._id });
  }
  if (!conversation) {
    conversation = await Conversation.create({
      userId: user._id,
      title: `Phone Voice: ${trimmed.slice(0, 40)}`,
      messages: [],
    });
  }

  conversation.messages.push({ role: 'user', content: trimmed });

  const reply = await generateAssistantReply({
    user,
    conversationMessages: conversation.messages,
    userMessage: trimmed,
  });

  conversation.messages.push({
    role: 'assistant',
    content: reply.content,
    metadata: reply.metadata,
  });
  await conversation.save();

  res.json({
    success: true,
    conversationId: conversation._id,
    reply: reply.content,
  });
});

export const phoneSpeechToText = asyncHandler(async (req, res) => {
  const token = req.body?.token || req.query?.token;
  await verifyPhoneCompanionToken(token);
  if (!req.file || !req.file.buffer?.length) {
    throw new ApiError(400, 'Audio file is required.');
  }

  const result = await transcribeAudioBuffer({
    buffer: req.file.buffer,
    originalName: req.file.originalname || 'speech.wav',
    mimeType: req.file.mimetype || 'audio/wav',
    lang: req.body?.lang || 'auto',
  });

  res.json({ success: true, ...result });
});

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
