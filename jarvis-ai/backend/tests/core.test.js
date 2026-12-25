import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

import app from '../app.js';
import env from '../config/env.js';
import { evaluateMathExpression, JARVIS_TOOL_DEFINITIONS } from '../services/toolService.js';
import { sendPhoneAlarmNotification, buildAlarmMessages, BANGLA_TASK_READY_VOICE } from '../services/alarmSchedulerService.js';
import {
  registerPhoneClient,
  updatePhoneClientStatus,
  getConnectedPhones,
  pushEventToPhoneClients,
} from '../services/phoneHubService.js';
import { getVapidPublicKey, sendWebPushToSubscriptions } from '../services/webPushService.js';
import { verifyFirebaseIdToken } from '../services/firebaseAuthService.js';
import User from '../models/User.js';
import Contact from '../models/Contact.js';
import PhoneMessageLog from '../models/PhoneMessageLog.js';
import { resolveMessagingChannel } from '../controllers/phoneMessageController.js';
import { runPythonParseVoiceCommand } from '../services/pythonVoicePhoneService.js';
import CvProfile from '../models/CvProfile.js';
import EmailCampaign from '../models/EmailCampaign.js';
import {
  extractEmailAddresses,
  runPythonParseEmailCommand,
  runPythonBulkSendEmails,
} from '../services/emailAutomationService.js';
import Task from '../models/Task.js';
import Note from '../models/Note.js';
import { validateEmail, validatePassword, sanitizeTags, isValidObjectId } from '../utils/validators.js';
import { performWebSearch } from '../services/searchService.js';
import { buildSystemPrompt, pickFallbackProactiveQuestion } from '../services/aiService.js';
import { extractTextFromFile } from '../services/fileService.js';
import { cleanTextForSpeech, buildTtsSegments, synthesizeSpeechBuffer } from '../services/ttsService.js';
import { transcribeAudioBuffer } from '../services/sttService.js';

const startEphemeralServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

test('Safe math evaluator handles arithmetic and blocks arbitrary code', () => {
  assert.equal(evaluateMathExpression('(42 * 18) + sqrt(625)'), 781);
  assert.equal(Math.round(evaluateMathExpression('2 ^ 10')), 1024);
  assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
  assert.throws(() => evaluateMathExpression('process.exit(1)'), /Unexpected|Unknown/);
});

test('Validators enforce email, password strength, ObjectId, and tags', () => {
  assert.equal(validateEmail('user@example.com'), true);
  assert.equal(validateEmail('invalid-email'), false);

  assert.equal(validatePassword('short1').valid, false);
  assert.equal(validatePassword('onlyletters').valid, false);
  assert.equal(validatePassword('SecurePass1').valid, true);

  assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
  assert.equal(isValidObjectId('not-an-id'), false);

  assert.deepEqual(sanitizeTags([' React ', 'node', 'react', '']), ['react', 'node']);
});

test('Web search returns unconfigured cleanly instead of fabricating results', async () => {
  const prevTavily = env.tavilyApiKey;
  const prevSerper = env.serperApiKey;
  env.tavilyApiKey = '';
  env.serperApiKey = '';
  try {
    const result = await performWebSearch('latest node release');
    assert.equal(result.configured, false);
    assert.equal(result.results.length, 0);
    assert.ok(result.error);
  } finally {
    env.tavilyApiKey = prevTavily;
    env.serperApiKey = prevSerper;
  }
});

test('buildSystemPrompt includes user profile, approved memories, and safety rules', () => {
  const prompt = buildSystemPrompt(
    {
      name: 'Jakaria',
      preferredLanguage: 'English',
      assistantSettings: { personality: 'technical', customInstructions: 'Use TypeScript.' },
    },
    [{ memoryType: 'project', content: 'Building JARVIS AI workspace' }]
  );

  assert.match(prompt, /Jakaria/);
  assert.match(prompt, /Building JARVIS AI workspace/);
  assert.match(prompt, /Use TypeScript\./);
  assert.match(prompt, /Never claim you searched the web/);
});

test('extractTextFromFile extracts UTF-8 text from txt files', async () => {
  const tmpFile = path.join(os.tmpdir(), `jarvis-test-${Date.now()}.txt`);
  await fs.writeFile(tmpFile, 'JARVIS diagnostic log\nStatus: OK', 'utf8');
  try {
    const extracted = await extractTextFromFile(tmpFile, 'diag.txt', 'text/plain');
    assert.equal(extracted, 'JARVIS diagnostic log\nStatus: OK');
  } finally {
    await fs.unlink(tmpFile);
  }
});

test('Express API health, protected routes, validation, and 404 handling', async () => {
  const { server, baseUrl } = await startEphemeralServer();
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.service, 'J.A.R.V.I.S. AI Backend');

    const protectedPaths = [
      '/api/auth/me',
      '/api/conversations',
      '/api/memories',
      '/api/tasks',
      '/api/notes',
      '/api/files',
      '/api/settings',
    ];

    for (const p of protectedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${p}`);
    }

    const ttsUnauthRes = await fetch(`${baseUrl}/api/ai/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'হ্যালো জার্ভিস' }),
    });
    assert.equal(ttsUnauthRes.status, 401);

    const sttUnauthRes = await fetch(`${baseUrl}/api/ai/stt`, {
      method: 'POST',
    });
    assert.equal(sttUnauthRes.status, 401);

    const proactiveUnauthRes = await fetch(`${baseUrl}/api/ai/proactive-question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(proactiveUnauthRes.status, 401);

    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'bad', password: '123' }),
    });
    assert.equal(badReg.status, 400);

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);

    const phonePageRes = await fetch(`${baseUrl}/phone-alarm?token=sample`);
    assert.equal(phonePageRes.status, 200);
    assert.match(phonePageRes.headers.get('content-type') || '', /text\/html/);

    const fbMissingTokenRes = await fetch(`${baseUrl}/api/auth/firebase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(fbMissingTokenRes.status, 400);

    const pmContactsRes = await fetch(`${baseUrl}/api/phone-messaging/contacts`);
    assert.equal(pmContactsRes.status, 401);

    const emailCfgRes = await fetch(`${baseUrl}/api/email/config`);
    assert.equal(emailCfgRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('TTS service cleans markdown, tags Bangla/English segments, and chunks long text', async () => {
  const cleaned = cleanTextForSpeech('**হ্যালো** `world` [link](https://example.com) ```js\nconsole.log(1)\n```');
  assert.equal(cleaned.includes('**'), false);
  assert.equal(cleaned.includes('https://'), false);
  assert.match(cleaned, /হ্যালো/);

  const segments = buildTtsSegments('হ্যালো, কেমন আছেন? Hello JARVIS! ' + 'ক'.repeat(250), 'auto');
  assert.ok(segments.length >= 3);
  assert.equal(segments[0].lang, 'bn');
  assert.equal(segments[1].lang, 'en');
  assert.ok(segments.every((s) => s.text.length <= 180));

  const seenCalls = [];
  const { buffer, contentType } = await synthesizeSpeechBuffer(
    'হ্যালো জার্ভিস। Hello friend.',
    'auto',
    async (text, lang) => {
      seenCalls.push({ text, lang });
      return Buffer.from(`${lang}:`);
    }
  );
  assert.equal(contentType, 'audio/mpeg');
  assert.equal(buffer.toString(), 'bn:en:');
  assert.equal(seenCalls.length, 2);
});

test('STT service passes bilingual prompt, normalizes language, and validates empty buffer', async () => {
  await assert.rejects(
    () => transcribeAudioBuffer({ buffer: Buffer.alloc(0) }),
    /Audio recording is empty/
  );

  let capturedPayload = null;
  const mockClient = {
    audio: {
      transcriptions: {
        create: async (payload) => {
          capturedPayload = payload;
          return { text: 'হ্যালো নেক্সাস, কেমন আছো?' };
        },
      },
    },
  };

  const resAuto = await transcribeAudioBuffer(
    { buffer: Buffer.from('RIFFfakewav'), originalName: 'speech.wav', mimeType: 'audio/wav', lang: 'auto' },
    mockClient
  );
  assert.equal(resAuto.text, 'হ্যালো নেক্সাস, কেমন আছো?');
  assert.equal(resAuto.language, 'auto');
  assert.equal(capturedPayload.language, undefined);
  assert.match(capturedPayload.prompt, /Bangla/);

  const resBn = await transcribeAudioBuffer(
    { buffer: Buffer.from('RIFFfakewav'), originalName: 'speech.wav', mimeType: 'audio/wav', lang: 'bn-BD' },
    mockClient
  );
  assert.equal(resBn.language, 'bn');
  assert.equal(capturedPayload.language, 'bn');
});

test('Proactive idle-question selector avoids repeating previously asked questions', () => {
  const first = pickFallbackProactiveQuestion([]);
  assert.ok(first && first.length > 5);

  const seen = [first];
  for (let i = 0; i < 6; i += 1) {
    const next = pickFallbackProactiveQuestion(seen);
    assert.equal(seen.includes(next), false);
    seen.push(next);
  }
});

test('Task and Note models and AI tools support alarm and repeat time fields', () => {
  const taskDoc = new Task({
    userId: '507f1f77bcf86cd799439011',
    title: 'Evening meeting',
    reminderAt: new Date('2026-12-19T18:00:00Z'),
    alarmEnabled: true,
    alarmRepeat: 'daily',
  });
  assert.equal(taskDoc.alarmEnabled, true);
  assert.equal(taskDoc.alarmRepeat, 'daily');
  assert.ok(taskDoc.reminderAt instanceof Date);

  const noteDoc = new Note({
    userId: '507f1f77bcf86cd799439011',
    title: 'Medicine reminder',
    content: 'Take vitamin at 9 PM',
    reminderAt: new Date('2026-12-19T21:00:00Z'),
    alarmEnabled: true,
    alarmRepeat: 'weekdays',
  });
  assert.equal(noteDoc.alarmEnabled, true);
  assert.equal(noteDoc.alarmRepeat, 'weekdays');

  const createTaskTool = JARVIS_TOOL_DEFINITIONS.find((t) => t.function.name === 'create_user_task');
  const createNoteTool = JARVIS_TOOL_DEFINITIONS.find((t) => t.function.name === 'create_user_note');
  assert.ok(createTaskTool.function.parameters.properties.reminderAt);
  assert.ok(createTaskTool.function.parameters.properties.alarmRepeat);
  assert.ok(createNoteTool.function.parameters.properties.reminderAt);
  assert.ok(createNoteTool.function.parameters.properties.alarmRepeat);
});

test('Phone alarm notifier dispatches urgent ntfy and Telegram messages cleanly', async () => {
  const requests = [];
  const mockFetch = async (url, init) => {
    requests.push({ url, init });
    return { ok: true, status: 200 };
  };

  const result = await sendPhoneAlarmNotification(
    {
      title: 'ওষুধ খাওয়ার সময়',
      body: 'রাতের ডোজ',
      itemType: 'task',
      reminderAt: '2026-12-19T14:00:00Z',
      ntfyTopic: 'https://ntfy.sh/nexus-jakaria-1234',
      telegramBotToken: 'bot-token-test',
      telegramChatId: '998877',
    },
    mockFetch
  );

  assert.equal(result.ntfy, true);
  assert.equal(result.telegram, true);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://ntfy.sh/nexus-jakaria-1234');
  assert.equal(requests[0].init.headers.Priority, 'urgent');
  assert.match(requests[0].init.body, /টাস্ক অ্যালার্ম/);
  assert.match(requests[1].url, /api\.telegram\.org\/botbot-token-test\/sendMessage/);
});

test('Phone alarm sends 3 sequential messages and Twilio Bangla voice call when configured', async () => {
  const msgs = buildAlarmMessages({
    title: 'প্রজেক্ট সাবমিশন',
    itemType: 'task',
    count: 3,
  });
  assert.equal(msgs.length, 3);
  assert.ok(msgs.some((m) => m.includes(BANGLA_TASK_READY_VOICE)));

  const prevSid = env.twilioAccountSid;
  const prevTok = env.twilioAuthToken;
  const prevFrom = env.twilioFromNumber;
  env.twilioAccountSid = 'ACtest123';
  env.twilioAuthToken = 'tokentest123';
  env.twilioFromNumber = '+15550001111';

  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 201 };
  };

  try {
    const res = await sendPhoneAlarmNotification(
      {
        title: 'প্রজেক্ট সাবমিশন',
        itemType: 'task',
        phoneNumber: '+8801700000000',
        phoneSmsCount: 3,
        phoneVoiceCallEnabled: true,
      },
      mockFetch
    );
    assert.equal(res.smsSent, 3);
    assert.equal(res.voiceCall, true);
    assert.equal(calls.length, 4); // 3 SMS + 1 Voice Call
    assert.match(calls[3].url, /\/Calls\.json$/);
    assert.match(decodeURIComponent(calls[3].init.body), /bn-IN/);
  } finally {
    env.twilioAccountSid = prevSid;
    env.twilioAuthToken = prevTok;
    env.twilioFromNumber = prevFrom;
  }
});

test('Phone hub registers client telemetry and pushes remote commands over SSE', () => {
  const writes = [];
  const fakeRes = {
    writableEnded: false,
    write: (chunk) => writes.push(chunk),
  };

  const { clientId, unregister } = registerPhoneClient('user-phone-test', fakeRes, 'client-1', {
    deviceName: 'Android Phone',
  });
  try {
    const updated = updatePhoneClientStatus('user-phone-test', clientId, {
      battery: 82,
      charging: true,
      micReady: true,
      notifReady: true,
    });
    assert.equal(updated, true);

    const phones = getConnectedPhones('user-phone-test');
    assert.equal(phones.length, 1);
    assert.equal(phones[0].battery, 82);
    assert.equal(phones[0].micReady, true);

    const delivered = pushEventToPhoneClients('user-phone-test', 'speak-message', {
      message: 'হ্যালো ফোন',
    });
    assert.equal(delivered, 1);
    assert.match(writes[0], /event: speak-message/);
  } finally {
    unregister();
    assert.equal(getConnectedPhones('user-phone-test').length, 0);
  }
});

test('Web Push service generates VAPID keys and prunes expired 410 subscriptions', async () => {
  const pubKey = getVapidPublicKey();
  assert.ok(pubKey && pubKey.length > 30);

  const subs = [
    { endpoint: 'https://push.example/ok', keys: { p256dh: 'key1', auth: 'auth1' } },
    { endpoint: 'https://push.example/gone', keys: { p256dh: 'key2', auth: 'auth2' } },
  ];

  const { sent, expiredEndpoints } = await sendWebPushToSubscriptions(
    subs,
    { title: 'Alarm', body: 'Test' },
    async (sub) => {
      if (sub.endpoint.endsWith('/gone')) {
        const err = new Error('Gone');
        err.statusCode = 410;
        throw err;
      }
    }
  );

  assert.equal(sent, 1);
  assert.deepEqual(expiredEndpoints, ['https://push.example/gone']);
});

test('Firebase auth service verifies RS256 ID tokens and User supports Firebase accounts', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const projectId = 'ai-personal-assistant-ae127';

  const validToken = jwt.sign(
    {
      email: 'jakaria@example.com',
      email_verified: true,
      name: 'Jakaria',
    },
    privateKey,
    {
      algorithm: 'RS256',
      keyid: 'kid-1',
      audience: projectId,
      issuer: `https://securetoken.googleapis.com/${projectId}`,
      subject: 'firebase-uid-999',
      expiresIn: '1h',
    }
  );

  const verified = await verifyFirebaseIdToken(validToken, {
    projectId,
    certsFetcher: async () => ({ 'kid-1': publicPem }),
  });

  assert.equal(verified.uid, 'firebase-uid-999');
  assert.equal(verified.email, 'jakaria@example.com');
  assert.equal(verified.name, 'Jakaria');

  await assert.rejects(
    () =>
      verifyFirebaseIdToken(validToken, {
        projectId: 'wrong-project',
        certsFetcher: async () => ({ 'kid-1': publicPem }),
      }),
    /Firebase authentication failed/
  );

  const fbUserDoc = new User({
    name: 'Jakaria',
    email: 'jakaria@example.com',
    authProvider: 'firebase',
    firebaseUid: 'firebase-uid-999',
  });
  await fbUserDoc.validate();
  assert.equal(await fbUserDoc.comparePassword('anything'), false);
});

test('Voice-to-Phone Python parser, Contact/Log schemas, and channel resolution work together', async () => {
  const contact = new Contact({
    userId: '507f1f77bcf86cd799439011',
    name: 'Mom',
    aliases: ['amma', 'mother'],
    telegramChatId: '123456',
    preferredChannel: 'telegram',
  });
  await contact.validate();

  const log = new PhoneMessageLog({
    userId: '507f1f77bcf86cd799439011',
    contactId: contact._id,
    recipientName: 'Mom',
    messageText: 'I will be home soon',
    mode: 'voice',
    channel: 'telegram',
    status: 'delivered',
  });
  await log.validate();

  const parsed = await runPythonParseVoiceCommand(
    'Send a voice message to Mom saying I will be home soon',
    [contact]
  );
  assert.equal(parsed.mode, 'voice');
  assert.equal(parsed.matchedContactId, String(contact._id));
  assert.match(parsed.messageText, /home soon/i);

  const resolved = resolveMessagingChannel({
    requestedChannel: 'auto',
    contact,
    user: { _id: '507f1f77bcf86cd799439011', assistantSettings: { telegramBotToken: 'tok' } },
  });
  assert.equal(resolved, 'telegram');

  // Test Bangla text message command & two-turn voice-only command + WhatsApp/recorded log
  const friendContact = new Contact({
    userId: '507f1f77bcf86cd799439011',
    name: 'Friend',
    aliases: ['বন্ধু', 'bondhu'],
    phoneNumber: '+8801700000000',
    preferredChannel: 'whatsapp',
  });
  await friendContact.validate();

  const bnTextParsed = await runPythonParseVoiceCommand(
    'Nexus, আমার বন্ধুকে একটি মেসেজ পাঠাও। তাকে বলো, আমি ১০ মিনিটের মধ্যে আসছি।',
    [friendContact]
  );
  assert.equal(bnTextParsed.mode, 'text');
  assert.equal(bnTextParsed.matchedContactId, String(friendContact._id));
  assert.equal(bnTextParsed.needsMessageContent, false);
  assert.match(bnTextParsed.messageText, /১০ মিনিটের মধ্যে আসছি/);

  const bnVoiceOnlyParsed = await runPythonParseVoiceCommand(
    'Nexus, আমার বন্ধুকে একটি ভয়েস মেসেজ পাঠাও।',
    [friendContact]
  );
  assert.equal(bnVoiceOnlyParsed.mode, 'voice');
  assert.equal(bnVoiceOnlyParsed.needsMessageContent, true);

  const waLog = new PhoneMessageLog({
    userId: '507f1f77bcf86cd799439011',
    contactId: friendContact._id,
    recipientName: 'Friend',
    messageText: 'Recorded voice message',
    mode: 'voice',
    audioSource: 'recorded',
    channel: 'whatsapp',
    audioFileName: 'voice-rec-123456-abcdef.wav',
    status: 'delivered',
  });
  await waLog.validate();
});

test('Email Automation Python parser, bulk extractor, dry-run MIME attachment, and schemas work', async () => {
  const sampleEmails = Array.from({ length: 20 }, (_, i) => `hr${i + 1}@company${i + 1}.com`);
  const extracted = extractEmailAddresses(`${sampleEmails.join(', ')}, hr1@company1.com`);
  assert.equal(extracted.length, 20);

  const parsed = await runPythonParseEmailCommand({
    command: 'এই ২০টি Email Address-এ আমার CV পাঠাও। প্রতিটি Email-এর সঙ্গে Junior Web Developer পদের জন্য একটি Professional Message পাঠাবে।',
    extraEmailsText: sampleEmails.join('\n'),
    senderName: 'Jakaria',
    hasCv: true,
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.recipients.length, 20);
  assert.equal(parsed.attachCv, true);
  assert.match(parsed.subject, /Junior Web Developer|Application|CV/i);
  assert.ok(parsed.body.length > 40);

  const cvDoc = new CvProfile({
    userId: '507f1f77bcf86cd799439011',
    label: 'My CV',
    originalName: 'Jakaria_CV.pdf',
    storedFileName: 'cv-123.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
  });
  await cvDoc.validate();

  const tmpCvPath = path.join(os.tmpdir(), `nexus-cv-test-${Date.now()}.pdf`);
  await fs.writeFile(tmpCvPath, Buffer.from('%PDF-1.4\n%test cv\n'));
  try {
    const dryRes = await runPythonBulkSendEmails({
      recipients: sampleEmails.slice(0, 3).map((email) => ({ email })),
      subject: parsed.subject,
      body: parsed.body,
      attachmentPath: tmpCvPath,
      attachmentName: 'Jakaria_CV.pdf',
      dryRun: true,
      senderConfig: { senderName: 'Jakaria', gmailAddress: 'jakaria@example.com' },
    });
    assert.equal(dryRes.success, true);
    assert.equal(dryRes.sentCount, 3);
    assert.equal(dryRes.failedCount, 0);
  } finally {
    await fs.unlink(tmpCvPath).catch(() => {});
  }

  const campaign = new EmailCampaign({
    userId: '507f1f77bcf86cd799439011',
    jobRole: 'Junior Web Developer',
    subject: parsed.subject,
    body: parsed.body,
    cvProfileId: cvDoc._id,
    cvOriginalName: cvDoc.originalName,
    totalRecipients: 3,
    sentCount: 3,
    failedCount: 0,
    status: 'completed',
    recipients: sampleEmails.slice(0, 3).map((email) => ({ email, status: 'sent' })),
  });
  await campaign.validate();
});

test('Blocked user schema fields and protect middleware enforcement work cleanly', async () => {
  const blockedUser = new User({
    name: 'Blocked User',
    email: 'blocked@example.com',
    password: 'StrongPassword1!',
    isBlocked: true,
    blockedReason: 'Spam violation',
    blockedAt: new Date(),
  });
  await blockedUser.validate();
  assert.equal(blockedUser.isBlocked, true);
  assert.equal(blockedUser.blockedReason, 'Spam violation');

  const origFindById = User.findById;
  const prevSecret = env.jwtSecret;
  env.jwtSecret = env.jwtSecret || 'test-jwt-secret-key';
  const token = jwt.sign({ userId: String(blockedUser._id) }, env.jwtSecret, { expiresIn: '1h' });

  User.findById = () => ({
    select: async () => blockedUser,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.message, /blocked/i);
    assert.equal(body.details?.code, 'ACCOUNT_BLOCKED');
  } finally {
    User.findById = origFindById;
    env.jwtSecret = prevSecret;
    await new Promise((resolve) => server.close(resolve));
  }
});
