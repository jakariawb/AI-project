import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import CvProfile from '../models/CvProfile.js';
import EmailCampaign from '../models/EmailCampaign.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';
import { CVS_DIR } from '../middleware/uploadMiddleware.js';
import {
  extractCvSummary,
  extractEmailAddresses,
  runPythonParseEmailCommand,
  runPythonBulkSendEmails,
  runPythonTestEmailConnection,
} from '../services/emailAutomationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ENV_PATH = path.resolve(__dirname, '../.env');

const reloadEnvVars = () => {
  if (fsSync.existsSync(BACKEND_ENV_PATH)) {
    dotenv.config({ path: BACKEND_ENV_PATH, override: true });
  }
};

const buildSafeEmailConfigView = (user) => {
  reloadEnvVars();
  const cfg = user?.assistantSettings?.emailConfig || {};
  const envGmail = process.env.GMAIL_USER || process.env.SMTP_USER || '';
  const envPass = process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '';
  const envToken = process.env.GMAIL_ACCESS_TOKEN || '';

  const effectiveAddress = (cfg.gmailAddress || envGmail || '').trim();
  const hasAppPassword = Boolean(cfg.gmailAppPassword || envPass);
  const hasAccessToken = Boolean(cfg.gmailAccessToken || envToken);
  const provider = cfg.provider || (hasAccessToken && !hasAppPassword ? 'gmail_api' : 'smtp');

  return {
    provider,
    senderName: cfg.senderName || user?.name || '',
    gmailAddress: effectiveAddress,
    smtpHost: cfg.smtpHost || process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: Number(cfg.smtpPort || process.env.SMTP_PORT || 587),
    hasAppPassword,
    hasAccessToken,
    usingEnvFallback: !cfg.gmailAddress && Boolean(envGmail),
    configured: Boolean(
      (provider === 'gmail_api' && hasAccessToken) ||
      (effectiveAddress && hasAppPassword)
    ),
  };
};

export const getEmailConfig = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    config: buildSafeEmailConfigView(req.user),
  });
});

export const updateEmailConfig = asyncHandler(async (req, res) => {
  const {
    provider,
    senderName,
    gmailAddress,
    gmailAppPassword,
    smtpHost,
    smtpPort,
    gmailAccessToken,
    resetToEnv = false,
  } = req.body || {};

  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found.');

  if (!user.assistantSettings.emailConfig) {
    user.assistantSettings.emailConfig = {};
  }
  const cfg = user.assistantSettings.emailConfig;

  if (resetToEnv) {
    cfg.provider = 'smtp';
    cfg.gmailAddress = '';
    cfg.gmailAppPassword = '';
    cfg.gmailAccessToken = '';
    cfg.smtpHost = 'smtp.gmail.com';
    cfg.smtpPort = 587;
  } else {
    if (provider && ['smtp', 'gmail_api'].includes(provider)) {
      cfg.provider = provider;
    }
    if (senderName !== undefined) {
      cfg.senderName = String(senderName).trim().slice(0, 80);
    }
    if (gmailAddress !== undefined) {
      cfg.gmailAddress = String(gmailAddress).trim().toLowerCase().slice(0, 120);
    }
    if (gmailAppPassword !== undefined && String(gmailAppPassword).trim()) {
      cfg.gmailAppPassword = String(gmailAppPassword).replace(/\s+/g, '').slice(0, 160);
    }
    if (smtpHost !== undefined) {
      cfg.smtpHost = String(smtpHost).trim().slice(0, 120) || 'smtp.gmail.com';
    }
    if (smtpPort !== undefined && !Number.isNaN(Number(smtpPort))) {
      cfg.smtpPort = Math.min(65535, Math.max(1, Number(smtpPort)));
    }
    if (gmailAccessToken !== undefined && String(gmailAccessToken).trim()) {
      cfg.gmailAccessToken = String(gmailAccessToken).trim().slice(0, 2048);
    }
  }

  await user.save();
  res.json({
    success: true,
    config: buildSafeEmailConfigView(user),
  });
});

export const testEmailConnection = asyncHandler(async (req, res) => {
  reloadEnvVars();
  const cfg = req.user?.assistantSettings?.emailConfig || {};
  const result = await runPythonTestEmailConnection({
    senderConfig: {
      provider: cfg.provider || 'smtp',
      senderName: cfg.senderName || req.user?.name || '',
      gmailAddress: cfg.gmailAddress || '',
      gmailAppPassword: cfg.gmailAppPassword || '',
      smtpHost: cfg.smtpHost || 'smtp.gmail.com',
      smtpPort: Number(cfg.smtpPort || 587),
      gmailAccessToken: cfg.gmailAccessToken || '',
    },
  });

  if (!result?.success) {
    throw new ApiError(502, result?.error || 'Could not connect to SMTP/Gmail server.');
  }

  res.json({
    success: true,
    detail: result.detail,
  });
});

export const listCvs = asyncHandler(async (req, res) => {
  const cvs = await CvProfile.find({ userId: req.user._id })
    .sort({ isDefault: -1, createdAt: -1 })
    .lean();
  res.json({ success: true, cvs });
});

export const uploadCv = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'Please select a PDF or DOCX CV file to upload.');
  }

  const label = String(req.body?.label || req.file.originalname || 'My CV').trim().slice(0, 100);
  const fullPath = path.join(CVS_DIR, req.file.filename);
  const extractedSummary = await extractCvSummary(fullPath, req.file.originalname);

  await CvProfile.updateMany({ userId: req.user._id }, { $set: { isDefault: false } });

  const cv = await CvProfile.create({
    userId: req.user._id,
    label,
    originalName: req.file.originalname,
    storedFileName: req.file.filename,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    extractedSummary,
    isDefault: true,
  });

  res.status(201).json({ success: true, cv });
});

export const setDefaultCv = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid CV ID.');
  }
  const target = await CvProfile.findOne({ _id: req.params.id, userId: req.user._id });
  if (!target) throw new ApiError(404, 'CV file not found.');

  await CvProfile.updateMany({ userId: req.user._id }, { $set: { isDefault: false } });
  target.isDefault = true;
  await target.save();

  res.json({ success: true, cv: target });
});

export const deleteCv = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid CV ID.');
  }
  const deleted = await CvProfile.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!deleted) throw new ApiError(404, 'CV file not found.');

  const filePath = path.join(CVS_DIR, deleted.storedFileName);
  await fs.unlink(filePath).catch(() => {});

  res.json({ success: true, message: 'CV deleted.' });
});

export const parseEmailInstruction = asyncHandler(async (req, res) => {
  const {
    command = '',
    extraEmailsText = '',
    cvId = null,
    language = 'auto',
  } = req.body || {};

  if (!String(command).trim() && !String(extraEmailsText).trim()) {
    throw new ApiError(400, 'Provide a voice/text command or recipient email addresses.');
  }

  let cvDoc = null;
  if (cvId && isValidObjectId(cvId)) {
    cvDoc = await CvProfile.findOne({ _id: cvId, userId: req.user._id }).lean();
  }
  if (!cvDoc) {
    cvDoc = await CvProfile.findOne({ userId: req.user._id }).sort({ isDefault: -1, createdAt: -1 }).lean();
  }

  const senderName =
    req.user?.assistantSettings?.emailConfig?.senderName || req.user?.name || 'Applicant';

  const parsed = await runPythonParseEmailCommand({
    command: String(command),
    extraEmailsText: String(extraEmailsText),
    senderName,
    hasCv: Boolean(cvDoc),
    cvSummary: cvDoc?.extractedSummary || '',
    language,
  });

  res.json({
    success: true,
    parsed,
    defaultCv: cvDoc,
  });
});

export const sendEmailCampaign = asyncHandler(async (req, res) => {
  const {
    recipients = [],
    subject = '',
    body = '',
    rawCommand = '',
    jobRole = '',
    cvId = null,
    attachCv = true,
    confirmed = false,
  } = req.body || {};

  if (confirmed !== true) {
    throw new ApiError(400, 'Explicit user confirmation is required before sending emails.');
  }

  const cleanSubject = String(subject || '').trim();
  const cleanBody = String(body || '').trim();
  if (!cleanSubject || !cleanBody) {
    throw new ApiError(400, 'Email subject and message body cannot be empty.');
  }

  const rawList = Array.isArray(recipients)
    ? recipients.map((r) => (typeof r === 'string' ? r : r?.email)).filter(Boolean)
    : extractEmailAddresses(String(recipients || ''));
  const normalizedEmails = extractEmailAddresses(rawList.join(' '));

  if (normalizedEmails.length === 0) {
    throw new ApiError(400, 'At least one valid recipient email address is required.');
  }
  if (normalizedEmails.length > 100) {
    throw new ApiError(400, 'Please send up to 100 recipients per campaign batch.');
  }

  let cvDoc = null;
  let attachmentPath = '';
  let attachmentName = '';
  let cvSizeBytes = 0;

  if (attachCv) {
    if (cvId && isValidObjectId(cvId)) {
      cvDoc = await CvProfile.findOne({ _id: cvId, userId: req.user._id }).lean();
    } else {
      cvDoc = await CvProfile.findOne({ userId: req.user._id }).sort({ isDefault: -1, createdAt: -1 }).lean();
    }

    if (cvDoc) {
      const diskPath = path.join(CVS_DIR, cvDoc.storedFileName);
      if (!fsSync.existsSync(diskPath)) {
        throw new ApiError(404, `CV file "${cvDoc.originalName}" is missing from disk. Please re-upload it.`);
      }
      attachmentPath = diskPath;
      attachmentName = cvDoc.originalName;
      cvSizeBytes = cvDoc.sizeBytes || 0;
    } else if (cvId) {
      throw new ApiError(404, 'Selected CV profile not found.');
    }
  }

  const cfg = req.user?.assistantSettings?.emailConfig || {};
  const provider = cfg.provider || 'smtp';

  const campaign = await EmailCampaign.create({
    userId: req.user._id,
    rawCommand: String(rawCommand || '').slice(0, 2000),
    jobRole: String(jobRole || '').slice(0, 120),
    subject: cleanSubject,
    body: cleanBody,
    cvProfileId: cvDoc?._id || null,
    cvOriginalName: attachmentName,
    cvSizeBytes,
    provider,
    totalRecipients: normalizedEmails.length,
    status: 'pending',
    recipients: normalizedEmails.map((email) => ({ email, status: 'pending' })),
  });

  const pyRes = await runPythonBulkSendEmails({
    recipients: normalizedEmails.map((email) => ({ email })),
    subject: cleanSubject,
    body: cleanBody,
    attachmentPath,
    attachmentName,
    senderConfig: {
      provider,
      senderName: cfg.senderName || req.user.name || '',
      gmailAddress: cfg.gmailAddress || '',
      gmailAppPassword: cfg.gmailAppPassword || '',
      smtpHost: cfg.smtpHost || 'smtp.gmail.com',
      smtpPort: Number(cfg.smtpPort || 587),
      gmailAccessToken: cfg.gmailAccessToken || '',
    },
  });

  const resultRows = Array.isArray(pyRes?.results) ? pyRes.results : [];
  const resultMap = new Map(resultRows.map((r) => [String(r.email || '').toLowerCase(), r]));
  const now = new Date();

  campaign.recipients = normalizedEmails.map((email) => {
    const r = resultMap.get(email);
    return {
      email,
      status: r?.status === 'sent' ? 'sent' : 'failed',
      messageId: r?.messageId || '',
      detail: r?.detail || '',
      error: r?.error || pyRes?.error || '',
      sentAt: r?.status === 'sent' ? now : null,
    };
  });

  campaign.sentCount = campaign.recipients.filter((r) => r.status === 'sent').length;
  campaign.failedCount = campaign.recipients.filter((r) => r.status === 'failed').length;
  campaign.errorMessage = pyRes?.error || '';
  campaign.status =
    campaign.sentCount === campaign.totalRecipients
      ? 'completed'
      : campaign.sentCount > 0
      ? 'partial'
      : 'failed';

  await campaign.save();

  if (campaign.sentCount === 0) {
    throw new ApiError(502, pyRes?.error || 'Failed to send emails. Check Gmail / SMTP credentials.');
  }

  res.json({
    success: true,
    campaign,
  });
});

export const getEmailHistory = asyncHandler(async (req, res) => {
  const campaigns = await EmailCampaign.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();
  res.json({ success: true, campaigns });
});
