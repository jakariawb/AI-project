import fs from 'fs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import Contact from '../models/Contact.js';
import Task from '../models/Task.js';
import PhoneMessageLog from '../models/PhoneMessageLog.js';
import EmailCampaign from '../models/EmailCampaign.js';

// Keep stdout clean for JSON output to Django
const writeStderr = (...args) => process.stderr.write(`${args.join(' ')}\n`);
console.log = writeStderr;
console.warn = writeStderr;

const readStdinPayload = () => {
  if (!process.argv.includes('--stdin')) return {};
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const main = async () => {
  try {
    await connectDB();
    const input = readStdinPayload();

    if (input.action === 'set_block') {
      const { mongoId, blocked, reason = '' } = input;
      if (!mongoId || !mongoose.isValidObjectId(mongoId)) {
        throw new Error('Valid mongoId is required for set_block.');
      }
      const isBlocked = Boolean(blocked);
      const updated = await User.findByIdAndUpdate(
        mongoId,
        {
          isBlocked,
          blockedReason: isBlocked ? String(reason || '').trim().slice(0, 300) : '',
          blockedAt: isBlocked ? new Date() : null,
        },
        { new: true }
      )
        .select('name email isBlocked blockedReason blockedAt')
        .lean();

      if (!updated) {
        throw new Error(`MongoDB user ${mongoId} not found.`);
      }

      process.stdout.write(
        JSON.stringify({
          success: true,
          user: {
            mongoId: String(updated._id),
            name: updated.name,
            email: updated.email,
            isBlocked: Boolean(updated.isBlocked),
            blockedReason: updated.blockedReason || '',
            blockedAt: updated.blockedAt || null,
          },
        })
      );
      return;
    }

    const [users, contacts, tasks, voiceMessages, emailCampaigns] = await Promise.all([
      User.find({})
        .select(
          'name email authProvider preferredLanguage isBlocked blockedReason blockedAt assistantSettings.personality assistantSettings.phoneNumber aiUsage createdAt'
        )
        .sort({ createdAt: -1 })
        .lean(),
      Contact.find({}).sort({ createdAt: -1 }).lean(),
      Task.find({}).sort({ createdAt: -1 }).lean(),
      PhoneMessageLog.find({}).sort({ createdAt: -1 }).limit(200).lean(),
      EmailCampaign.find({}).sort({ createdAt: -1 }).limit(200).lean(),
    ]);

    const payload = {
      success: true,
      counts: {
        users: users.length,
        contacts: contacts.length,
        tasks: tasks.length,
        voiceMessages: voiceMessages.length,
        emailCampaigns: emailCampaigns.length,
      },
      users: users.map((u) => ({
        mongoId: String(u._id),
        name: u.name,
        email: u.email,
        authProvider: u.authProvider || 'local',
        preferredLanguage: u.preferredLanguage || 'English',
        isBlocked: Boolean(u.isBlocked),
        blockedReason: u.blockedReason || '',
        blockedAt: u.blockedAt || null,
        phoneNumber: u.assistantSettings?.phoneNumber || '',
        personality: u.assistantSettings?.personality || 'professional',
        totalMessages: u.aiUsage?.totalMessages || 0,
        totalTokens: u.aiUsage?.totalTokens || 0,
        lastActiveAt: u.aiUsage?.lastActiveAt || null,
        createdAt: u.createdAt,
      })),
      contacts: contacts.map((c) => ({
        mongoId: String(c._id),
        userId: String(c.userId),
        name: c.name,
        aliases: Array.isArray(c.aliases) ? c.aliases.join(', ') : '',
        phoneNumber: c.phoneNumber || '',
        telegramChatId: c.telegramChatId || '',
        ntfyTopic: c.ntfyTopic || '',
        preferredChannel: c.preferredChannel || 'auto',
        isSelfPhone: Boolean(c.isSelfPhone),
      })),
      tasks: tasks.map((t) => ({
        mongoId: String(t._id),
        userId: String(t.userId),
        title: t.title,
        description: t.description || '',
        priority: t.priority || 'medium',
        status: t.status || 'pending',
        alarmAt: t.reminderAt || t.dueDate || null,
        alarmRepeat: t.alarmRepeat || 'none',
        alarmEnabled: Boolean(t.alarmEnabled),
      })),
      voiceMessages: voiceMessages.map((m) => ({
        mongoId: String(m._id),
        userId: String(m.userId),
        recipientName: m.recipientName,
        messageText: m.messageText,
        mode: m.mode || 'text',
        channel: m.channel || 'auto',
        status: m.status || 'pending',
        deliveryDetail: m.deliveryDetail || '',
        errorMessage: m.errorMessage || '',
      })),
      emailCampaigns: emailCampaigns.map((e) => ({
        mongoId: String(e._id),
        userId: String(e.userId),
        jobRole: e.jobRole || '',
        subject: e.subject,
        body: e.body,
        cvOriginalName: e.cvOriginalName || '',
        provider: e.provider || 'smtp',
        recipientsCsv: Array.isArray(e.recipients) ? e.recipients.map((r) => r.email).join(', ') : '',
        totalRecipients: e.totalRecipients || 0,
        sentCount: e.sentCount || 0,
        failedCount: e.failedCount || 0,
        status: e.status || 'pending',
        errorMessage: e.errorMessage || '',
      })),
    };

    process.stdout.write(JSON.stringify(payload));
  } catch (err) {
    process.stdout.write(JSON.stringify({ success: false, error: err.message }));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

main();
