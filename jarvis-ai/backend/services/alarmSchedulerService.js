import Task from '../models/Task.js';
import Note from '../models/Note.js';
import User from '../models/User.js';
import env from '../config/env.js';
import { pushAlarmToPhoneClients } from './phoneHubService.js';
import { sendWebPushToUser } from './webPushService.js';

const POLL_INTERVAL_MS = 15000;
const REQUEST_TIMEOUT_MS = 10000;

export const BANGLA_TASK_READY_VOICE =
  'আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।';

let schedulerTimer = null;
let isRunningCycle = false;

const escapeXml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export const buildAlarmMessages = ({
  title,
  body = '',
  itemType = 'task',
  reminderAt = null,
  count = 3,
}) => {
  const label = itemType === 'note' ? 'নোট' : 'টাস্ক';
  const timeText = reminderAt ? new Date(reminderAt).toLocaleString() : 'এখনই';
  const safeCount = Math.min(5, Math.max(1, Number(count) || 3));

  const allMessages = [
    `⏰ ${label} অ্যালার্ম: "${title}" (${timeText})`,
    `🗣️ ${BANGLA_TASK_READY_VOICE}`,
    body
      ? `📋 বিবরণ: ${body}`
      : `✅ "${title}" কাজটি এখন শুরু বা কমপ্লিট করুন।`,
    `🔔 রিমাইন্ডার: আপনার নির্ধারিত ${label} "${title}" অপেক্ষা করছে।`,
    `⚡ অনুগ্রহ করে আপনার ${label} স্ট্যাটাস আপডেট করুন।`,
  ];

  return allMessages.slice(0, safeCount);
};

export const isTwilioConfigured = () =>
  Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioFromNumber);

const sendTwilioSms = async ({ to, body }, fetchImpl) => {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    env.twilioAccountSid
  )}/Messages.json`;
  const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString('base64');
  const form = new URLSearchParams({
    To: to,
    From: env.twilioFromNumber,
    Body: body,
  });

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Twilio SMS HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }
};

const sendTwilioVoiceCall = async ({ to, spokenBangla }, fetchImpl) => {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    env.twilioAccountSid
  )}/Calls.json`;
  const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString('base64');
  const twiml = `<Response><Say language="bn-IN">${escapeXml(
    spokenBangla
  )}</Say><Pause length="1"/><Say language="bn-IN">${escapeXml(spokenBangla)}</Say></Response>`;

  const form = new URLSearchParams({
    To: to,
    From: env.twilioFromNumber,
    Twiml: twiml,
  });

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Twilio Call HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }
};

/**
 * Send high-priority phone messages, Bangla voice call, and/or push alerts.
 */
export const sendPhoneAlarmNotification = async (
  {
    title,
    body = '',
    itemType = 'task',
    reminderAt = null,
    phoneNumber = '',
    phoneSmsCount = 3,
    phoneVoiceCallEnabled = true,
    ntfyTopic = '',
    telegramBotToken = '',
    telegramChatId = '',
  },
  fetchImpl = fetch
) => {
  const results = {
    smsSent: 0,
    voiceCall: false,
    ntfy: false,
    telegram: false,
    errors: [],
  };

  const messages = buildAlarmMessages({
    title,
    body,
    itemType,
    reminderAt,
    count: phoneSmsCount,
  });
  const combinedText = messages.join('\n');
  const spokenBangla = `${BANGLA_TASK_READY_VOICE} টাস্কের নাম: ${title}।`;

  const cleanPhone = String(phoneNumber || '').trim();
  if (cleanPhone && isTwilioConfigured()) {
    for (const msg of messages) {
      try {
        await sendTwilioSms({ to: cleanPhone, body: msg }, fetchImpl);
        results.smsSent += 1;
      } catch (err) {
        results.errors.push(err.message);
      }
    }

    if (phoneVoiceCallEnabled) {
      try {
        await sendTwilioVoiceCall({ to: cleanPhone, spokenBangla }, fetchImpl);
        results.voiceCall = true;
      } catch (err) {
        results.errors.push(err.message);
      }
    }
  }

  const cleanTopic = String(ntfyTopic || '').trim().replace(/^https?:\/\/ntfy\.sh\//i, '');
  if (cleanTopic) {
    try {
      const res = await fetchImpl(`https://ntfy.sh/${encodeURIComponent(cleanTopic)}`, {
        method: 'POST',
        headers: {
          Title: `Personal Assistant ${itemType === 'note' ? 'Note' : 'Task'} Alarm`,
          Priority: 'urgent',
          Tags: 'alarm_clock,rotating_light,bell',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: combinedText,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) {
        results.errors.push(`ntfy HTTP ${res.status}`);
      } else {
        results.ntfy = true;
      }
    } catch (err) {
      results.errors.push(`ntfy: ${err.message}`);
    }
  }

  const botToken = String(telegramBotToken || '').trim();
  const chatId = String(telegramChatId || '').trim();
  if (botToken && chatId) {
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: combinedText,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) {
        results.errors.push(`Telegram HTTP ${res.status}`);
      } else {
        results.telegram = true;
      }
    } catch (err) {
      results.errors.push(`Telegram: ${err.message}`);
    }
  }

  return results;
};

export const processDuePhoneAlarms = async () => {
  if (isRunningCycle) return;
  isRunningCycle = true;

  try {
    const now = new Date();
    const [dueTasks, dueNotes] = await Promise.all([
      Task.find({
        status: { $ne: 'completed' },
        alarmEnabled: true,
        reminderAt: { $ne: null, $lte: now },
        phoneNotifiedAt: null,
      })
        .limit(50)
        .lean(),
      Note.find({
        alarmEnabled: true,
        reminderAt: { $ne: null, $lte: now },
        phoneNotifiedAt: null,
      })
        .limit(50)
        .lean(),
    ]);

    const items = [
      ...dueTasks.map((t) => ({ ...t, itemType: 'task' })),
      ...dueNotes.map((n) => ({ ...n, itemType: 'note' })),
    ];
    if (items.length === 0) return;

    const userIds = [...new Set(items.map((i) => String(i.userId)))];
    const users = await User.find({ _id: { $in: userIds } })
      .select('assistantSettings')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u.assistantSettings || {}]));

    for (const item of items) {
      const settings = userMap.get(String(item.userId)) || {};
      const messages = buildAlarmMessages({
        title: item.title,
        body: item.description || item.content || '',
        itemType: item.itemType,
        reminderAt: item.reminderAt,
        count: settings.phoneSmsCount || 3,
      });

      const deliveredViaBrowser = pushAlarmToPhoneClients(item.userId, {
        id: String(item._id),
        itemType: item.itemType,
        title: item.title,
        description: item.description || item.content || '',
        reminderAt: item.reminderAt,
        alarmRepeat: item.alarmRepeat || 'none',
        voiceText: `${BANGLA_TASK_READY_VOICE} টাস্ক: ${item.title}।`,
        messages,
      });

      const webPushRes = await sendWebPushToUser(item.userId, {
        type: 'alarm',
        id: String(item._id),
        itemType: item.itemType,
        title: `⏰ ${item.title}`,
        body: BANGLA_TASK_READY_VOICE,
        messages,
        voiceText: `${BANGLA_TASK_READY_VOICE} টাস্ক: ${item.title}।`,
      }).catch(() => ({ sent: 0 }));

      let deliveredViaExternal = false;
      if (settings.phoneNotifyEnabled) {
        const hasExternalChannel =
          Boolean(settings.phoneNumber && isTwilioConfigured()) ||
          Boolean(settings.ntfyTopic) ||
          Boolean(settings.telegramBotToken && settings.telegramChatId);

        if (hasExternalChannel) {
          const outcome = await sendPhoneAlarmNotification({
            title: item.title,
            body: item.description || item.content || '',
            itemType: item.itemType,
            reminderAt: item.reminderAt,
            phoneNumber: settings.phoneNumber,
            phoneSmsCount: settings.phoneSmsCount || 3,
            phoneVoiceCallEnabled: settings.phoneVoiceCallEnabled !== false,
            ntfyTopic: settings.ntfyTopic,
            telegramBotToken: settings.telegramBotToken,
            telegramChatId: settings.telegramChatId,
          });
          deliveredViaExternal =
            outcome.smsSent > 0 || outcome.voiceCall || outcome.ntfy || outcome.telegram;
        }
      }

      if (deliveredViaBrowser > 0 || webPushRes.sent > 0 || deliveredViaExternal) {
        const Model = item.itemType === 'task' ? Task : Note;
        await Model.updateOne({ _id: item._id }, { $set: { phoneNotifiedAt: new Date() } });
      }
    }
  } catch (err) {
    console.error('[ALARM SCHEDULER ERROR]', err.message);
  } finally {
    isRunningCycle = false;
  }
};

export const startAlarmScheduler = () => {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(processDuePhoneAlarms, POLL_INTERVAL_MS);
  schedulerTimer.unref?.();
};

export const stopAlarmScheduler = () => {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
};
