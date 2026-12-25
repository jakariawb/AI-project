import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Mail,
  Mic,
  MicOff,
  Upload,
  FileText,
  Sparkles,
  Send,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Settings2,
  Paperclip,
  Plus,
  X,
  Users,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { emailService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { connectGmailWithGooglePopup } from '../config/firebase';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { isConfirmationPhrase, isCancellationPhrase } from '../utils/phoneMessagingHelper';
import JarvisOrb from '../components/JarvisOrb';

const EMAIL_EXTRACT_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const extractUniqueEmails = (...sources) => {
  const seen = new Set();
  const list = [];
  for (const src of sources) {
    const matches = String(src || '').match(EMAIL_EXTRACT_REGEX) || [];
    for (const m of matches) {
      const normalized = m.trim().toLowerCase();
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        list.push(normalized);
      }
    }
  }
  return list;
};

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export default function EmailAutomationPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  // Config & CV library state
  const [emailConfig, setEmailConfig] = useState(null);
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [cfgProvider, setCfgProvider] = useState('smtp');
  const [cfgSenderName, setCfgSenderName] = useState('');
  const [cfgGmailAddress, setCfgGmailAddress] = useState('');
  const [cfgAppPassword, setCfgAppPassword] = useState('');
  const [cfgSmtpHost, setCfgSmtpHost] = useState('smtp.gmail.com');
  const [cfgSmtpPort, setCfgSmtpPort] = useState(587);
  const [cfgAccessToken, setCfgAccessToken] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConfig, setTestingConfig] = useState(false);

  const [cvs, setCvs] = useState([]);
  const [selectedCvId, setSelectedCvId] = useState('');
  const [attachCv, setAttachCv] = useState(true);
  const [uploadingCv, setUploadingCv] = useState(false);

  // Composer inputs (Voice / Text + Multiple Recipients)
  const [speechLang, setSpeechLang] = useState('bn-BD');
  const [handsFreeConfirm, setHandsFreeConfirm] = useState(true);
  const [commandInput, setCommandInput] = useState('');
  const [recipientsRaw, setRecipientsRaw] = useState('');
  const [singleEmailInput, setSingleEmailInput] = useState('');

  // Editable Draft + Confirmation Preview state
  const [draft, setDraft] = useState(null);
  // draft shape: { rawCommand, jobRole, recipients: string[], subject, body, attachCv, cvId, language }
  const [parsing, setParsing] = useState(false);
  const [sending, setSending] = useState(false);
  const [awaitingVoiceConfirm, setAwaitingVoiceConfirm] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [expandedCampaignId, setExpandedCampaignId] = useState(null);
  const [connectionError, setConnectionError] = useState('');

  const voiceHandlerRef = useRef(null);
  const draftRef = useRef(draft);
  const awaitingConfirmRef = useRef(awaitingVoiceConfirm);
  const recipientsRawRef = useRef(recipientsRaw);
  const selectedCvIdRef = useRef(selectedCvId);
  const cvsRef = useRef(cvs);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    awaitingConfirmRef.current = awaitingVoiceConfirm;
  }, [awaitingVoiceConfirm]);

  useEffect(() => {
    recipientsRawRef.current = recipientsRaw;
  }, [recipientsRaw]);

  useEffect(() => {
    selectedCvIdRef.current = selectedCvId;
  }, [selectedCvId]);

  useEffect(() => {
    cvsRef.current = cvs;
  }, [cvs]);

  const parsedRecipients = useMemo(
    () => extractUniqueEmails(recipientsRaw, commandInput),
    [recipientsRaw, commandInput]
  );

  const selectedCv = useMemo(
    () => cvs.find((c) => c._id === (draft?.cvId || selectedCvId)) || cvs[0] || null,
    [cvs, draft?.cvId, selectedCvId]
  );

  const loadAll = useCallback(async () => {
    try {
      const [cfgRes, cvRes, histRes] = await Promise.all([
        emailService.getConfig(),
        emailService.listCvs(),
        emailService.history(),
      ]);

      const c = cfgRes.config;
      setEmailConfig(c);
      if (c && !c.configured) {
        setShowConfigPanel(true);
      }
      setCfgProvider(c?.provider || 'smtp');
      setCfgSenderName(c?.senderName || user?.name || '');
      setCfgGmailAddress(c?.gmailAddress || '');
      setCfgSmtpHost(c?.smtpHost || 'smtp.gmail.com');
      setCfgSmtpPort(c?.smtpPort || 587);

      const cvList = cvRes.cvs || [];
      setCvs(cvList);
      if (cvList.length > 0) {
        const def = cvList.find((item) => item.isDefault) || cvList[0];
        setSelectedCvId((prev) => prev || def._id);
      }

      const histList = histRes.campaigns || [];
      setCampaigns(histList);
      if (histList.length > 0) {
        setExpandedCampaignId((prev) => prev || histList[0]._id);
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load email automation data.'), 'error');
    }
  }, [showToast, user?.name]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const voice = useVoiceAssistant({
    voiceName: user?.assistantSettings?.voiceName || '',
    voiceRate: user?.assistantSettings?.voiceRate || 1,
    voicePitch: user?.assistantSettings?.voicePitch || 1,
    voiceEnabled: user?.assistantSettings?.voiceEnabled !== false,
    recognitionLang: speechLang,
    isProcessing: parsing || sending,
    onFinalTranscript: (spoken) => {
      voiceHandlerRef.current?.(spoken);
    },
  });

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await emailService.updateConfig({
        provider: cfgProvider,
        senderName: cfgSenderName.trim(),
        gmailAddress: cfgGmailAddress.trim(),
        ...(cfgAppPassword.trim() ? { gmailAppPassword: cfgAppPassword.trim() } : {}),
        smtpHost: cfgSmtpHost.trim(),
        smtpPort: Number(cfgSmtpPort || 587),
        ...(cfgAccessToken.trim() ? { gmailAccessToken: cfgAccessToken.trim() } : {}),
      });
      setEmailConfig(res.config);
      setCfgAppPassword('');
      setCfgAccessToken('');
      setShowConfigPanel(false);
      showToast('Email sender settings saved securely.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save email settings.'), 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetToEnvConfig = async () => {
    setSavingConfig(true);
    setConnectionError('');
    try {
      const res = await emailService.updateConfig({ resetToEnv: true });
      const c = res.config;
      setEmailConfig(c);
      setCfgProvider(c?.provider || 'smtp');
      setCfgGmailAddress(c?.gmailAddress || '');
      setCfgSmtpHost(c?.smtpHost || 'smtp.gmail.com');
      setCfgSmtpPort(c?.smtpPort || 587);
      setCfgAppPassword('');
      setCfgAccessToken('');
      showToast(`Switched to backend/.env (${c?.gmailAddress || 'env'})!`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not reset email config.'), 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConfig(true);
    setConnectionError('');
    try {
      const res = await emailService.testConnection();
      showToast(res.detail || 'SMTP/Gmail connection successful!', 'success');
    } catch (err) {
      const msg = getErrorMessage(err, 'Email connection test failed.');
      setConnectionError(msg);
      showToast(msg, 'error');
    } finally {
      setTestingConfig(false);
    }
  };

  const handleConnectGoogleGmail = async () => {
    setSavingConfig(true);
    setConnectionError('');
    try {
      const googleRes = await connectGmailWithGooglePopup();
      if (!googleRes.accessToken) {
        throw new Error('Google did not return a Gmail access token.');
      }
      const res = await emailService.updateConfig({
        provider: 'gmail_api',
        senderName: cfgSenderName.trim() || googleRes.displayName || user?.name || '',
        gmailAddress: googleRes.email || cfgGmailAddress.trim(),
        gmailAccessToken: googleRes.accessToken,
      });
      setEmailConfig(res.config);
      setCfgProvider('gmail_api');
      if (googleRes.email) setCfgGmailAddress(googleRes.email);
      showToast(`Connected Gmail API as ${googleRes.email || 'Google Account'}!`, 'success');
    } catch (err) {
      const msg = getErrorMessage(err, 'Could not connect Google Gmail API.');
      setConnectionError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCvUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingCv(true);
    try {
      const res = await emailService.uploadCv(file, file.name);
      showToast(`Uploaded CV: ${res.cv.originalName}`, 'success');
      setSelectedCvId(res.cv._id);
      if (draft) {
        setDraft((prev) => ({ ...prev, cvId: res.cv._id, attachCv: true }));
      }
      await loadAll();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload CV file.'), 'error');
    } finally {
      setUploadingCv(false);
    }
  };

  const handleAddSingleEmail = () => {
    const extracted = extractUniqueEmails(singleEmailInput);
    if (extracted.length === 0) {
      showToast('Enter a valid email address.', 'warning');
      return;
    }
    const merged = extractUniqueEmails(recipientsRaw, extracted.join(', '));
    setRecipientsRaw(merged.join(', '));
    if (draft) {
      setDraft((prev) => ({ ...prev, recipients: merged }));
    }
    setSingleEmailInput('');
  };

  const handleRemoveRecipient = (emailToRemove) => {
    const filtered = parsedRecipients.filter((e) => e !== emailToRemove);
    setRecipientsRaw(filtered.join(', '));
    if (draft) {
      setDraft((prev) => ({
        ...prev,
        recipients: prev.recipients.filter((e) => e !== emailToRemove),
      }));
    }
  };

  const handlePrepareEmail = async (overrideCommand = null) => {
    const cmd = String(overrideCommand ?? commandInput).trim();
    const extraEmails = recipientsRawRef.current || recipientsRaw;
    if (!cmd && !extraEmails.trim()) {
      showToast('Write or speak an instruction, or paste recipient email addresses first.', 'warning');
      return;
    }

    setParsing(true);
    if (overrideCommand !== null) {
      setCommandInput(cmd);
    }
    try {
      const activeCvId = selectedCvIdRef.current || cvsRef.current[0]?._id || null;
      const res = await emailService.parse({
        command: cmd || 'Send my CV with a professional email message.',
        extraEmailsText: extraEmails,
        cvId: activeCvId,
      });

      const p = res.parsed || {};
      const mergedRecipients = extractUniqueEmails(
        ...(p.recipients || []),
        extraEmails,
        cmd
      );
      if (mergedRecipients.length > 0) {
        setRecipientsRaw(mergedRecipients.join(', '));
      }

      const nextDraft = {
        rawCommand: cmd,
        jobRole: p.jobRole || '',
        recipients: mergedRecipients,
        subject: p.subject || 'Job Application & CV',
        body: p.body || '',
        attachCv: p.attachCv !== false && attachCv,
        cvId: res.defaultCv?._id || activeCvId || '',
        language: p.language || 'en',
      };

      setDraft(nextDraft);

      if (handsFreeConfirm && user?.assistantSettings?.voiceEnabled !== false) {
        setAwaitingVoiceConfirm(true);
        awaitingConfirmRef.current = true;
        const count = nextDraft.recipients.length;
        const cvNote =
          nextDraft.attachCv && (res.defaultCv || selectedCv)
            ? ` সাথে ${(res.defaultCv || selectedCv).originalName} CV সংযুক্ত আছে।`
            : '';
        const promptText =
          count > 0
            ? `${count}টি ইমেইল ঠিকানায় "${nextDraft.subject}" বিষয়ে ইমেইল পাঠাতে প্রস্তুত।${cvNote} পাঠাতে চাইলে 'হ্যাঁ' বা 'পাঠাও' বলো, অথবা 'বাতিল' বলো।`
            : `ইমেইল ড্রাফট তৈরি হয়েছে, কিন্তু কোনো প্রাপকের Email Address পাওয়া যায়নি। অনুগ্রহ করে ইমেইল ঠিকানা যোগ করুন।`;

        await voice.speak(promptText);
        if (awaitingConfirmRef.current && count > 0) {
          voice.startListening();
        }
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to prepare email draft.'), 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmSendCampaign = useCallback(
    async (overrideDraft = null) => {
      const active = overrideDraft || draftRef.current;
      if (!active || sending) return;
      if (!active.recipients?.length) {
        showToast('Add at least one recipient email address before sending.', 'warning');
        return;
      }
      if (!active.subject?.trim() || !active.body?.trim()) {
        showToast('Subject and email body are required.', 'warning');
        return;
      }

      setSending(true);
      setAwaitingVoiceConfirm(false);
      awaitingConfirmRef.current = false;

      try {
        const res = await emailService.send({
          recipients: active.recipients,
          subject: active.subject.trim(),
          body: active.body.trim(),
          rawCommand: active.rawCommand,
          jobRole: active.jobRole,
          cvId: active.attachCv ? active.cvId || selectedCv?._id || null : null,
          attachCv: Boolean(active.attachCv && (active.cvId || selectedCv?._id)),
          confirmed: true,
        });

        const c = res.campaign;
        showToast(
          `Sent ${c.sentCount}/${c.totalRecipients} email(s)${c.failedCount ? `, ${c.failedCount} failed` : ''}!`,
          c.failedCount ? 'warning' : 'success'
        );
        setDraft(null);
        setExpandedCampaignId(c._id);
        await loadAll();

        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(
            `${c.totalRecipients}টি ইমেইলের মধ্যে ${c.sentCount}টি সফলভাবে পাঠানো হয়েছে।`
          );
        }
      } catch (err) {
        const msg = getErrorMessage(err, 'Failed to send bulk emails.');
        setConnectionError(msg);
        showToast(msg, 'error');
        await loadAll();
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(`দুঃখিত, ইমেইল পাঠানো যায়নি। ${msg}`);
        }
      } finally {
        setSending(false);
      }
    },
    [sending, selectedCv, showToast, loadAll, user?.assistantSettings?.voiceEnabled, voice]
  );

  voiceHandlerRef.current = async (spoken) => {
    const clean = String(spoken || '').trim();
    if (!clean) return;

    if (awaitingConfirmRef.current && draftRef.current) {
      if (isConfirmationPhrase(clean)) {
        await handleConfirmSendCampaign(draftRef.current);
        return;
      }
      if (isCancellationPhrase(clean)) {
        setAwaitingVoiceConfirm(false);
        setDraft(null);
        showToast('Bulk email cancelled.', 'info');
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak('ঠিক আছে, ইমেইল পাঠানো বাতিল করা হয়েছে।');
        }
        return;
      }
    }

    await handlePrepareEmail(clean);
  };

  const orbState = voice.isListening
    ? 'listening'
    : parsing || sending
    ? 'thinking'
    : voice.isSpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Mail className="w-6 h-6 text-[#00D9FF]" />
            Smart Email Automation
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Send bulk job applications &amp; CV attachments using voice or text commands with preview confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-mono ${
              emailConfig?.configured
                ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {emailConfig?.configured
              ? `Ready (${emailConfig.gmailAddress || 'Gmail API'})`
              : 'Email Not Configured'}
          </span>

          <select
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value)}
            className="jarvis-input py-2 text-xs w-36"
            aria-label="Speech language"
          >
            <option value="bn-BD">বাংলা + English</option>
            <option value="en-US">English</option>
          </select>

          <button
            type="button"
            onClick={() => setHandsFreeConfirm((v) => !v)}
            className={`jarvis-btn-secondary py-2 px-3 text-xs ${
              handsFreeConfirm ? 'border-[#22C55E]/50 text-[#22C55E]' : ''
            }`}
          >
            {handsFreeConfirm ? 'Voice Confirm: ON' : 'Voice Confirm: OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowConfigPanel((v) => !v)}
            className="jarvis-btn-secondary py-2 px-3 text-xs"
          >
            <Settings2 className="w-4 h-4 text-[#00D9FF]" />
            Gmail / SMTP Setup
          </button>
        </div>
      </div>

      {/* Inline Delivery / Connection Troubleshooting Banner */}
      {connectionError && (
        <section className="jarvis-glass rounded-2xl p-4 border border-red-500/40 bg-red-500/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-red-200 space-y-1">
            <p className="font-semibold flex items-center gap-1.5 text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Email Delivery Error
            </p>
            <p className="font-mono break-all">{connectionError}</p>
            <p className="text-[#E2E8F0]">
              If your Antivirus Mail Shield or network blocks SMTP AUTH/ports 465/587, click{' '}
              <strong>Use Gmail API (HTTPS Port 443)</strong> instead.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingConfig}
              onClick={handleConnectGoogleGmail}
              className="jarvis-btn-primary text-xs"
            >
              <ShieldCheck className="w-4 h-4" />
              Use Gmail API (HTTPS 443)
            </button>
            <button
              type="button"
              onClick={() => setConnectionError('')}
              className="jarvis-btn-secondary text-xs py-1.5 px-2.5"
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {/* Secure Sender Configuration Drawer */}
      {showConfigPanel && (
        <section className="jarvis-glass rounded-2xl p-5 border border-[#00D9FF]/35 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Secure Email Sender Configuration (Gmail SMTP / Gmail API)
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Credentials are stored privately on the backend server (or backend/.env) and never sent back to the browser.
                For Gmail, turn on 2-Step Verification and generate a 16-character App Password at myaccount.google.com/apppasswords.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowConfigPanel(false)}
              className="text-[#94A3B8] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveConfig} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Provider</label>
              <select
                value={cfgProvider}
                onChange={(e) => setCfgProvider(e.target.value)}
                className="jarvis-input py-2 text-xs"
              >
                <option value="smtp">Gmail / Custom SMTP (App Password)</option>
                <option value="gmail_api">Gmail REST API (OAuth Token)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Your Sender Name</label>
              <input
                type="text"
                value={cfgSenderName}
                onChange={(e) => setCfgSenderName(e.target.value)}
                placeholder="Jakaria Hossain"
                className="jarvis-input py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Sender Email Address</label>
              <input
                type="email"
                value={cfgGmailAddress}
                onChange={(e) => setCfgGmailAddress(e.target.value)}
                placeholder="you@gmail.com"
                className="jarvis-input py-2 text-xs"
              />
            </div>

            {cfgProvider === 'smtp' ? (
              <>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">
                    Gmail App Password {emailConfig?.hasAppPassword ? '(saved — enter to replace)' : ''}
                  </label>
                  <input
                    type="password"
                    value={cfgAppPassword}
                    onChange={(e) => setCfgAppPassword(e.target.value)}
                    placeholder={emailConfig?.hasAppPassword ? '••••••••••••••••' : '16-char Google App Password'}
                    className="jarvis-input py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">SMTP Host</label>
                  <input
                    type="text"
                    value={cfgSmtpHost}
                    onChange={(e) => setCfgSmtpHost(e.target.value)}
                    className="jarvis-input py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">SMTP Port (587 or 465)</label>
                  <input
                    type="number"
                    value={cfgSmtpPort}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setCfgSmtpPort(Number(e.target.value) || 587)}
                    className="jarvis-input py-2 text-xs"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-3">
                <label className="block text-xs text-[#94A3B8] mb-1">
                  Gmail OAuth2 Access Token {emailConfig?.hasAccessToken ? '(saved — enter to replace)' : ''}
                </label>
                <input
                  type="password"
                  value={cfgAccessToken}
                  onChange={(e) => setCfgAccessToken(e.target.value)}
                  placeholder="ya29...."
                  className="jarvis-input py-2 text-xs"
                />
              </div>
            )}

            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingConfig || testingConfig}
                  onClick={handleConnectGoogleGmail}
                  className="jarvis-btn-secondary text-xs border-[#00D9FF]/40 text-[#00D9FF]"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Connect Gmail with Google (HTTPS Port 443)
                </button>
                <button
                  type="button"
                  disabled={savingConfig || testingConfig}
                  onClick={handleResetToEnvConfig}
                  className="jarvis-btn-secondary text-xs"
                >
                  Use backend/.env
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={testingConfig || savingConfig}
                  onClick={handleTestConnection}
                  className="jarvis-btn-secondary text-xs"
                >
                  {testingConfig ? 'Testing...' : 'Test Connection'}
                </button>
                <button type="submit" disabled={savingConfig} className="jarvis-btn-primary text-xs">
                  {savingConfig ? 'Saving...' : 'Save Sender Config'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Top Row: CV Manager & Bulk Recipients */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CV Upload & Selection */}
        <section className="jarvis-glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-[#00D9FF]" />
                CV Attachment (PDF / DOCX)
              </h2>
              <p className="text-xs text-[#94A3B8]">Upload once and attach automatically to any email campaign.</p>
            </div>

            <label className="jarvis-btn-secondary py-1.5 px-3 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#00D9FF]" />
              {uploadingCv ? 'Uploading...' : 'Upload CV'}
              <input
                type="file"
                accept=".pdf,.docx,.doc"
                onChange={handleCvUpload}
                disabled={uploadingCv}
                className="hidden"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#E2E8F0] cursor-pointer">
            <input
              type="checkbox"
              checked={attachCv}
              onChange={(e) => {
                const checked = e.target.checked;
                setAttachCv(checked);
                if (draft) setDraft((prev) => ({ ...prev, attachCv: checked }));
              }}
              className="rounded border-white/20 bg-[#0D1424]"
            />
            Attach selected CV file automatically
          </label>

          {cvs.length === 0 ? (
            <p className="text-xs text-[#94A3B8] py-3 border border-dashed border-white/10 rounded-xl text-center">
              No CV uploaded yet. Upload your PDF or DOCX CV above.
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {cvs.map((cv) => {
                const isSelected = selectedCv?._id === cv._id;
                return (
                  <div
                    key={cv._id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition ${
                      isSelected
                        ? 'bg-[#00D9FF]/15 border-[#00D9FF]/50 text-white'
                        : 'bg-[#0D1424]/70 border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        setSelectedCvId(cv._id);
                        if (draft) setDraft((prev) => ({ ...prev, cvId: cv._id }));
                        await emailService.setDefaultCv(cv._id).catch(() => {});
                      }}
                      className="flex items-center gap-2 min-w-0 text-left flex-1"
                    >
                      <FileText className="w-4 h-4 text-[#00D9FF] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium truncate text-white">{cv.originalName}</p>
                        <p className="text-[11px] text-[#94A3B8]">
                          {formatBytes(cv.sizeBytes)} {cv.isDefault ? '• Default CV' : ''}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await emailService.deleteCv(cv._id);
                        loadAll();
                      }}
                      className="p-1.5 hover:text-red-400"
                      aria-label={`Delete ${cv.originalName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bulk Recipient Emails */}
        <section className="jarvis-glass rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#00D9FF]" />
              Recipient Email Addresses
            </h2>
            <span className="rounded-full bg-[#00D9FF]/15 border border-[#00D9FF]/30 px-2.5 py-0.5 text-[11px] font-mono text-[#00D9FF]">
              {parsedRecipients.length} valid email{parsedRecipients.length === 1 ? '' : 's'}
            </span>
          </div>

          <textarea
            rows={3}
            value={recipientsRaw}
            onChange={(e) => setRecipientsRaw(e.target.value)}
            placeholder="Paste 1 to 100 email addresses separated by commas, spaces, or new lines (e.g. hr@company1.com, jobs@company2.com)..."
            className="jarvis-input text-xs"
          />

          <div className="flex items-center gap-2">
            <input
              type="email"
              value={singleEmailInput}
              onChange={(e) => setSingleEmailInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSingleEmail();
                }
              }}
              placeholder="Add single email address..."
              className="jarvis-input py-1.5 text-xs"
            />
            <button type="button" onClick={handleAddSingleEmail} className="jarvis-btn-secondary py-1.5 px-3 text-xs shrink-0">
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          {parsedRecipients.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
              {parsedRecipients.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0D1424]/80 border border-white/10 px-2 py-1 text-[11px] text-[#E2E8F0]"
                >
                  {email}
                  <button
                    type="button"
                    onClick={() => handleRemoveRecipient(email)}
                    className="text-[#94A3B8] hover:text-red-400"
                    aria-label={`Remove ${email}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Voice + Text Instruction Composer */}
      <section className="jarvis-glass rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
        <JarvisOrb
          state={orbState}
          size="md"
          voiceLevel={voice.audioLevel}
          voiceBands={voice.voiceBands}
          onClick={voice.isListening ? voice.stopListening : voice.startListening}
        />

        <div className="text-sm min-h-[24px]">
          {voice.isListening ? (
            <p className="text-[#22C55E] font-mono">
              {awaitingVoiceConfirm
                ? 'Listening for confirmation ("হ্যাঁ" / "পাঠাও" / "Confirm" or "বাতিল")...'
                : voice.interimTranscript || 'Speak your email instruction (e.g. "আমার CV এই Email Address-গুলোতে পাঠিয়ে দাও")'}
            </p>
          ) : parsing ? (
            <p className="text-purple-300 font-mono">Drafting professional email &amp; extracting recipients...</p>
          ) : sending ? (
            <p className="text-[#00D9FF] font-mono">Sending emails sequentially to recipients...</p>
          ) : (
            <p className="text-[#94A3B8]">
              Speak a voice command or write an instruction below to draft your bulk email
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {voice.isListening ? (
            <button type="button" onClick={voice.stopListening} className="jarvis-btn-danger text-xs">
              <MicOff className="w-4 h-4" />
              Stop Listening
            </button>
          ) : (
            <button type="button" onClick={voice.startListening} className="jarvis-btn-primary text-xs">
              <Mic className="w-4 h-4" />
              Speak Email Command
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handlePrepareEmail();
          }}
          className="w-full max-w-3xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2"
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder='e.g. "এই Email Address-গুলোতে আমার CV পাঠাও। Junior Web Developer পদের জন্য একটি Professional Message পাঠাবে।"'
            className="jarvis-input text-sm flex-1"
          />
          <button
            type="submit"
            disabled={parsing || (!commandInput.trim() && parsedRecipients.length === 0)}
            className="jarvis-btn-secondary shrink-0 justify-center"
          >
            <Sparkles className="w-4 h-4 text-[#00D9FF]" />
            {parsing ? 'Drafting...' : 'Draft & Preview'}
          </button>
        </form>
      </section>

      {/* Final Preview & User Confirmation Panel */}
      {draft && (
        <section className="jarvis-glass rounded-2xl p-6 border-2 border-[#00D9FF]/50 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#00D9FF]" />
              Email Preview &amp; Confirmation Before Sending
            </h2>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setAwaitingVoiceConfirm(false);
              }}
              className="text-[#94A3B8] hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl bg-[#0D1424]/80 border border-white/10 p-3 space-y-1">
              <p className="text-[#94A3B8]">
                <span className="font-semibold text-white">From:</span>{' '}
                {emailConfig?.senderName || user?.name} &lt;{emailConfig?.gmailAddress || 'Configure sender email'}&gt;
              </p>
              <p className="text-[#94A3B8]">
                <span className="font-semibold text-white">Recipients ({draft.recipients.length}):</span>{' '}
                {draft.recipients.length > 0
                  ? draft.recipients.slice(0, 6).join(', ') +
                    (draft.recipients.length > 6 ? ` +${draft.recipients.length - 6} more` : '')
                  : 'None added yet — paste email addresses above'}
              </p>
            </div>

            <div className="rounded-xl bg-[#0D1424]/80 border border-white/10 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-[#00D9FF]" />
                  Attachment Preview
                </p>
                <p className="text-[#94A3B8] truncate mt-0.5">
                  {draft.attachCv && selectedCv
                    ? `${selectedCv.originalName} (${formatBytes(selectedCv.sizeBytes)})`
                    : 'No CV file attached'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#E2E8F0] shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.attachCv}
                  onChange={(e) => setDraft((prev) => ({ ...prev, attachCv: e.target.checked }))}
                />
                Attach
              </label>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Email Subject</label>
              <input
                type="text"
                value={draft.subject}
                onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
                className="jarvis-input text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                Email Message Body (Editable before final confirmation)
              </label>
              <textarea
                rows={7}
                value={draft.body}
                onChange={(e) => setDraft((prev) => ({ ...prev, body: e.target.value }))}
                className="jarvis-input text-sm leading-relaxed"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setAwaitingVoiceConfirm(false);
              }}
              className="jarvis-btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sending || draft.recipients.length === 0 || !draft.subject.trim() || !draft.body.trim()}
              onClick={() => handleConfirmSendCampaign()}
              className="jarvis-btn-primary text-xs"
            >
              <Send className="w-4 h-4" />
              {sending
                ? `Sending to ${draft.recipients.length} recipients...`
                : `Confirm & Send to ${draft.recipients.length} Email${draft.recipients.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </section>
      )}

      {/* Bulk Campaign Delivery Status & Per-Email Logs */}
      <section className="jarvis-glass rounded-2xl p-5 space-y-3">
        <h2 className="font-display font-semibold text-white">Bulk Email Delivery Status &amp; History</h2>
        {campaigns.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-4 text-center">No email campaigns sent yet.</p>
        ) : (
          <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {campaigns.map((camp) => {
              const expanded = expandedCampaignId === camp._id;
              return (
                <div
                  key={camp._id}
                  className="rounded-xl bg-[#0D1424]/80 border border-white/10 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white truncate">{camp.subject}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase ${
                            camp.status === 'completed'
                              ? 'bg-[#22C55E]/15 text-[#22C55E]'
                              : camp.status === 'partial'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {camp.status} ({camp.sentCount}/{camp.totalRecipients})
                        </span>
                      </div>
                      <p className="text-[#94A3B8]">
                        {camp.cvOriginalName ? `Attachment: ${camp.cvOriginalName} • ` : ''}
                        {new Date(camp.createdAt).toLocaleString()}
                      </p>
                      {camp.errorMessage && (
                        <p className="text-red-300 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {camp.errorMessage}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedCampaignId(expanded ? null : camp._id)}
                      className="jarvis-btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                    >
                      {expanded ? 'Hide Recipients' : `View ${camp.recipients?.length || 0} Recipients`}
                    </button>
                  </div>

                  {expanded && camp.recipients?.length > 0 && (
                    <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {camp.recipients.map((r) => (
                        <div
                          key={r.email}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#070B14]/70 px-2.5 py-1.5 border border-white/5"
                        >
                          <span className="truncate text-[#E2E8F0]">{r.email}</span>
                          <span
                            title={r.error || r.detail || ''}
                            className={`font-mono text-[10px] uppercase shrink-0 ${
                              r.status === 'sent' ? 'text-[#22C55E]' : 'text-red-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
