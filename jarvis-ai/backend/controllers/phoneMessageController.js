import path from 'path';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import Contact from '../models/Contact.js';
import PhoneMessageLog from '../models/PhoneMessageLog.js';
import User from '../models/User.js';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';
import {
  VOICE_MESSAGES_DIR,
  runPythonSpeechRecognition,
  runPythonTtsToFile,
  runPythonParseVoiceCommand,
  runPythonSendMessage,
  saveRecordedVoiceBuffer,
} from '../services/pythonVoicePhoneService.js';
import {
  getConnectedPhoneCount,
  getLanIpv4Addresses,
  pushEventToPhoneClients,
} from '../services/phoneHubService.js';
import { sendWebPushToUser } from '../services/webPushService.js';
import { isTwilioConfigured } from '../services/alarmSchedulerService.js';

const SAFE_AUDIO_FILENAME_REGEX = /^voice-(?:rec-)?\d+-[a-f0-9]+\.(?:mp3|wav|ogg|webm)$/;

const AUDIO_CONTENT_TYPES = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
};

export const resolveMessagingChannel = ({ requestedChannel = 'auto', contact = null, user = null }) => {
  const settings = user?.assistantSettings || {};
  const reqChan = String(requestedChannel || 'auto').toLowerCase();
  if (reqChan !== 'auto') return reqChan;

  if (contact?.preferredChannel && contact.preferredChannel !== 'auto') {
    return contact.preferredChannel;
  }

  const livePhones = user?._id ? getConnectedPhoneCount(user._id) : 0;
  const pushSubs = settings.phonePushSubscriptions?.length || 0;
  if (livePhones > 0 || pushSubs > 0) return 'phone_link';

  const hasTelegram = Boolean(settings.telegramBotToken && (contact?.telegramChatId || settings.telegramChatId));
  if (hasTelegram) return 'telegram';

  const hasNtfy = Boolean(contact?.ntfyTopic || settings.ntfyTopic);
  if (hasNtfy) return 'ntfy';

  const hasSms = Boolean(isTwilioConfigured() && (contact?.phoneNumber || settings.phoneNumber));
  if (hasSms) return 'sms';

  return 'phone_link';
};

const ensureDefaultSelfContact = async (user) => {
  const existing = await Contact.find({ userId: user._id }).sort({ isSelfPhone: -1, name: 1 }).lean();
  if (existing.length > 0) return existing;

  const settings = user.assistantSettings || {};
  const selfContact = await Contact.create({
    userId: user._id,
    name: 'My Phone',
    aliases: ['self', 'my phone', 'phone', 'আমার ফোন'],
    phoneNumber: settings.phoneNumber || '',
    telegramChatId: settings.telegramChatId || '',
    ntfyTopic: settings.ntfyTopic || '',
    preferredChannel: 'auto',
    isSelfPhone: true,
  });

  return [selfContact.toObject()];
};

export const listContacts = asyncHandler(async (req, res) => {
  const contacts = await ensureDefaultSelfContact(req.user);
  res.json({ success: true, contacts });
});

export const createContact = asyncHandler(async (req, res) => {
  const {
    name,
    aliases = [],
    phoneNumber = '',
    telegramChatId = '',
    ntfyTopic = '',
    preferredChannel = 'auto',
    isSelfPhone = false,
  } = req.body || {};

  if (!name || !String(name).trim()) {
    throw new ApiError(400, 'Contact name is required.');
  }

  const parsedAliases = Array.isArray(aliases)
    ? aliases.map((a) => String(a).trim()).filter(Boolean)
    : String(aliases || '')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

  const contact = await Contact.create({
    userId: req.user._id,
    name: String(name).trim(),
    aliases: parsedAliases.slice(0, 12),
    phoneNumber: String(phoneNumber || '').trim(),
    telegramChatId: String(telegramChatId || '').trim(),
    ntfyTopic: String(ntfyTopic || '').trim().replace(/^https?:\/\/ntfy\.sh\//i, ''),
    preferredChannel: ['auto', 'phone_link', 'telegram', 'ntfy', 'sms', 'whatsapp'].includes(preferredChannel)
      ? preferredChannel
      : 'auto',
    isSelfPhone: Boolean(isSelfPhone),
  });

  res.status(201).json({ success: true, contact });
});

export const updateContact = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid contact ID.');
  }

  const allowed = ['name', 'aliases', 'phoneNumber', 'telegramChatId', 'ntfyTopic', 'preferredChannel', 'isSelfPhone'];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }
  if (updates.ntfyTopic !== undefined) {
    updates.ntfyTopic = String(updates.ntfyTopic).trim().replace(/^https?:\/\/ntfy\.sh\//i, '');
  }

  const contact = await Contact.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    updates,
    { new: true, runValidators: true }
  );
  if (!contact) throw new ApiError(404, 'Contact not found.');

  res.json({ success: true, contact });
});

export const deleteContact = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid contact ID.');
  }

  const deleted = await Contact.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!deleted) throw new ApiError(404, 'Contact not found.');

  res.json({ success: true, message: 'Contact deleted.' });
});

export const parseVoiceCommand = asyncHandler(async (req, res) => {
  let transcript = String(req.body?.transcript || '').trim();
  const lang = String(req.body?.lang || 'auto');
  let sttEngine = 'direct-transcript';

  if (!transcript && req.file?.buffer?.length) {
    const sttRes = await runPythonSpeechRecognition({
      buffer: req.file.buffer,
      originalName: req.file.originalname || 'command.wav',
      mimeType: req.file.mimetype || 'audio/wav',
      lang: lang === 'auto' ? 'bn-BD' : lang,
    });
    transcript = String(sttRes.text || '').trim();
    sttEngine = sttRes.engine;
  }

  if (!transcript) {
    throw new ApiError(400, 'Please speak a voice command or enter a message.');
  }

  const contacts = await ensureDefaultSelfContact(req.user);
  const parsed = await runPythonParseVoiceCommand(transcript, contacts);

  const matchedContact =
    contacts.find((c) => String(c._id) === String(parsed.matchedContactId)) ||
    contacts.find((c) => c.isSelfPhone) ||
    contacts[0] ||
    null;

  const resolvedChannel = resolveMessagingChannel({
    requestedChannel: parsed.channel || 'auto',
    contact: matchedContact,
    user: req.user,
  });

  res.json({
    success: true,
    transcript,
    sttEngine,
    parsed: {
      ...parsed,
      matchedContactId: matchedContact ? String(matchedContact._id) : null,
      recipientName: matchedContact?.name || parsed.recipientQuery || 'My Phone',
      resolvedChannel,
    },
    matchedContact,
  });
});

export const previewVoiceAudio = asyncHandler(async (req, res) => {
  const { text, lang = 'auto' } = req.body || {};
  if (!text || !String(text).trim()) {
    throw new ApiError(400, 'Message text is required to generate voice preview.');
  }

  const ttsRes = await runPythonTtsToFile(String(text).trim(), String(lang));
  res.json({
    success: true,
    audioFileName: ttsRes.audioFileName,
    audioUrl: `/api/phone-messaging/audio/${ttsRes.audioFileName}`,
    audioSource: 'tts',
    lang: ttsRes.lang,
    engine: ttsRes.engine,
  });
});

export const uploadRecordedVoiceAudio = asyncHandler(async (req, res) => {
  if (!req.file?.buffer?.length) {
    throw new ApiError(400, 'Recorded voice audio file is required.');
  }

  const lang = String(req.body?.lang || 'bn-BD');
  const saved = await saveRecordedVoiceBuffer({
    buffer: req.file.buffer,
    originalName: req.file.originalname || 'voice-message.wav',
    mimeType: req.file.mimetype || 'audio/wav',
    lang,
  });

  res.status(201).json({
    success: true,
    audioFileName: saved.audioFileName,
    audioUrl: `/api/phone-messaging/audio/${saved.audioFileName}`,
    audioSource: 'recorded',
    transcript: saved.transcript,
    sttEngine: saved.sttEngine,
  });
});

export const streamVoiceAudio = asyncHandler(async (req, res) => {
  const { filename } = req.params;
  if (!SAFE_AUDIO_FILENAME_REGEX.test(filename || '')) {
    throw new ApiError(400, 'Invalid audio filename.');
  }

  const token = req.cookies?.jarvis_token || req.query?.token || (
    req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : ''
  );
  if (!token || !env.jwtSecret) {
    throw new ApiError(401, 'Authentication required to access audio message.');
  }

  let decoded;
  try {
    decoded = jwt.verify(String(token), env.jwtSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired audio token.');
  }

  const user = await User.findById(decoded.userId).select('_id').lean();
  if (!user) throw new ApiError(401, 'Account not found.');

  const fullPath = path.join(VOICE_MESSAGES_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    throw new ApiError(404, 'Audio message file not found.');
  }

  const ext = path.extname(filename).toLowerCase();
  res.setHeader('Content-Type', AUDIO_CONTENT_TYPES[ext] || 'audio/mpeg');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(fullPath);
});

export const sendPhoneMessage = asyncHandler(async (req, res) => {
  const {
    contactId = null,
    recipientName = 'My Phone',
    rawCommand = '',
    messageText = '',
    mode = 'text',
    audioSource = 'none',
    channel = 'auto',
    language = 'auto',
    audioFileName = '',
    confirmed = false,
  } = req.body || {};

  if (confirmed !== true) {
    throw new ApiError(400, 'Explicit user confirmation is required before sending.');
  }

  let contact = null;
  if (contactId && isValidObjectId(contactId)) {
    contact = await Contact.findOne({ _id: contactId, userId: req.user._id }).lean();
  }
  if (!contact) {
    const contacts = await ensureDefaultSelfContact(req.user);
    contact = contacts[0] || null;
  }

  const safeMode = mode === 'voice' ? 'voice' : 'text';
  const resolvedChannel = resolveMessagingChannel({
    requestedChannel: channel,
    contact,
    user: req.user,
  });

  let finalAudioName = SAFE_AUDIO_FILENAME_REGEX.test(audioFileName || '') ? audioFileName : '';
  let audioDiskPath = finalAudioName ? path.join(VOICE_MESSAGES_DIR, finalAudioName) : '';
  const hasRecordedAudio = Boolean(audioDiskPath && fs.existsSync(audioDiskPath) && finalAudioName.includes('voice-rec-'));

  let cleanText = String(messageText || '').trim();
  if (!cleanText && safeMode === 'voice' && hasRecordedAudio) {
    cleanText = 'Recorded voice message';
  }
  if (!cleanText) {
    throw new ApiError(400, 'Message text cannot be empty.');
  }

  let finalAudioSource = 'none';
  if (safeMode === 'voice') {
    if (audioDiskPath && fs.existsSync(audioDiskPath)) {
      finalAudioSource = audioSource === 'recorded' || hasRecordedAudio ? 'recorded' : 'tts';
    } else {
      const generated = await runPythonTtsToFile(cleanText, language);
      finalAudioName = generated.audioFileName;
      audioDiskPath = generated.outPath;
      finalAudioSource = 'tts';
    }
  }

  const log = await PhoneMessageLog.create({
    userId: req.user._id,
    contactId: contact?._id || null,
    recipientName: contact?.name || String(recipientName).trim() || 'My Phone',
    rawCommand: String(rawCommand || '').slice(0, 1000),
    messageText: cleanText,
    mode: safeMode,
    audioSource: finalAudioSource,
    channel: resolvedChannel,
    language,
    audioFileName: finalAudioName,
    status: 'pending',
  });

  const settings = req.user.assistantSettings || {};

  if (resolvedChannel === 'phone_link') {
    const phoneToken = jwt.sign({ userId: req.user._id, scope: 'phone-companion' }, env.jwtSecret, {
      expiresIn: '30d',
    });
    const lanIps = getLanIpv4Addresses();
    const hostBase = lanIps.length > 0 ? `http://${lanIps[0]}:${env.port}` : `http://localhost:${env.port}`;
    const phoneAudioUrl = finalAudioName
      ? `${hostBase}/api/phone-messaging/audio/${finalAudioName}?token=${encodeURIComponent(phoneToken)}`
      : '';

    const sseCount = pushEventToPhoneClients(req.user._id, 'voice-message', {
      id: String(log._id),
      sender: req.user.name,
      recipient: log.recipientName,
      message: cleanText,
      mode: safeMode,
      audioUrl: phoneAudioUrl,
      voiceText: cleanText,
      ts: new Date().toISOString(),
    });

    const pushRes = await sendWebPushToUser(req.user._id, {
      type: 'speak',
      id: String(log._id),
      title: `📩 Message to ${log.recipientName}`,
      body: cleanText,
      voiceText: cleanText,
      audioUrl: phoneAudioUrl,
    }).catch(() => ({ sent: 0 }));

    if (sseCount === 0 && pushRes.sent === 0) {
      log.status = 'failed';
      log.errorMessage = 'No phone connected via Phone Link or Background Push.';
      await log.save();
      throw new ApiError(
        400,
        'No phone is connected on Phone Link yet. Open the Phone Link on your phone or choose Telegram/ntfy/SMS.'
      );
    }

    log.status = sseCount > 0 ? 'delivered' : 'sent';
    log.deliveryDetail = `Phone Link (live: ${sseCount}, background push: ${pushRes.sent})`;
    await log.save();
    return res.json({ success: true, log });
  }

  // Dispatch via Python Messaging Bridge (Telegram / ntfy / Twilio SMS)
  const pyResult = await runPythonSendMessage({
    channel: resolvedChannel,
    mode: safeMode,
    messageText: cleanText,
    audioPath: audioDiskPath,
    contact: contact || {},
    credentials: {
      telegramBotToken: settings.telegramBotToken || '',
      telegramChatId: settings.telegramChatId || '',
      ntfyTopic: settings.ntfyTopic || '',
      phoneNumber: settings.phoneNumber || '',
    },
  });

  if (!pyResult?.success) {
    log.status = 'failed';
    log.errorMessage = pyResult?.error || 'Messaging delivery failed.';
    await log.save();
    throw new ApiError(502, log.errorMessage);
  }

  log.status = 'delivered';
  log.deliveryDetail = pyResult.detail || `Delivered via ${resolvedChannel}`;
  await log.save();

  res.json({ success: true, log });
});

export const getMessageHistory = asyncHandler(async (req, res) => {
  const logs = await PhoneMessageLog.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  res.json({ success: true, logs });
});
