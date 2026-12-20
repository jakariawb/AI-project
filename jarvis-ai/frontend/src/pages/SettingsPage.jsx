import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Settings,
  Save,
  Volume2,
  Trash2,
  AlertOctagon,
  Brain,
  MessageSquare,
  Smartphone,
  BellRing,
  Copy,
  Check,
  Wifi,
  WifiOff,
  Battery,
  ExternalLink,
  RefreshCw,
  Send,
  Mic,
  Vibrate,
  Sun,
  MapPin,
  Flashlight,
  Camera,
  Clipboard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { settingsService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import ConfirmModal from '../components/ConfirmModal';

const PERSONALITIES = [
  { value: 'professional', label: 'Professional Assistant (Balanced & Executive)' },
  { value: 'friendly', label: 'Friendly & Conversational' },
  { value: 'concise', label: 'Concise & High-Signal' },
  { value: 'technical', label: 'Deep Technical Architect' },
  { value: 'mentor', label: 'Patient Technical Mentor' },
];

export default function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'English');
  const [personality, setPersonality] = useState(user?.assistantSettings?.personality || 'professional');
  const [voiceEnabled, setVoiceEnabled] = useState(user?.assistantSettings?.voiceEnabled !== false);
  const [voiceName, setVoiceName] = useState(user?.assistantSettings?.voiceName || '');
  const [voiceRate, setVoiceRate] = useState(user?.assistantSettings?.voiceRate || 1.0);
  const [voicePitch, setVoicePitch] = useState(user?.assistantSettings?.voicePitch || 1.0);
  const [streamingEnabled, setStreamingEnabled] = useState(
    user?.assistantSettings?.streamingEnabled !== false
  );
  const [autoWelcome, setAutoWelcome] = useState(
    user?.assistantSettings?.autoWelcome !== false
  );
  const [continuousVoice, setContinuousVoice] = useState(
    user?.assistantSettings?.continuousVoice !== false
  );
  const [windowsAutoStart, setWindowsAutoStart] = useState(false);
  const [phoneNotifyEnabled, setPhoneNotifyEnabled] = useState(
    Boolean(user?.assistantSettings?.phoneNotifyEnabled)
  );
  const [phoneNumber, setPhoneNumber] = useState(user?.assistantSettings?.phoneNumber || '');
  const [phoneSmsCount, setPhoneSmsCount] = useState(user?.assistantSettings?.phoneSmsCount || 3);
  const [phoneVoiceCallEnabled, setPhoneVoiceCallEnabled] = useState(
    user?.assistantSettings?.phoneVoiceCallEnabled !== false
  );
  const [phoneLinkData, setPhoneLinkData] = useState(null);
  const [copiedPhoneLink, setCopiedPhoneLink] = useState(false);
  const [remotePhoneMsg, setRemotePhoneMsg] = useState('');
  const [phoneUrlToOpen, setPhoneUrlToOpen] = useState('');
  const [phoneClipboardText, setPhoneClipboardText] = useState('');
  const [phoneVolume, setPhoneVolume] = useState(100);
  const [phoneTorchOn, setPhoneTorchOn] = useState(false);
  const [phoneWakeLock, setPhoneWakeLock] = useState(true);
  const [lastPhoneAction, setLastPhoneAction] = useState('');
  const [ntfyTopic, setNtfyTopic] = useState(user?.assistantSettings?.ntfyTopic || '');
  const [telegramBotToken, setTelegramBotToken] = useState(
    user?.assistantSettings?.telegramBotToken || ''
  );
  const [telegramChatId, setTelegramChatId] = useState(
    user?.assistantSettings?.telegramChatId || ''
  );
  const [testingPhoneAlarm, setTestingPhoneAlarm] = useState(false);
  const [customInstructions, setCustomInstructions] = useState(
    user?.assistantSettings?.customInstructions || ''
  );

  const [saving, setSaving] = useState(false);
  const [clearScope, setClearScope] = useState(null);
  const [clearing, setClearing] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const voice = useVoiceAssistant({ voiceName, voiceRate, voicePitch, voiceEnabled });

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setAvatar(user.avatar || '');
    setPreferredLanguage(user.preferredLanguage || 'English');
    setPersonality(user.assistantSettings?.personality || 'professional');
    setVoiceEnabled(user.assistantSettings?.voiceEnabled !== false);
    setVoiceName(user.assistantSettings?.voiceName || '');
    setVoiceRate(user.assistantSettings?.voiceRate || 1.0);
    setVoicePitch(user.assistantSettings?.voicePitch || 1.0);
    setStreamingEnabled(user.assistantSettings?.streamingEnabled !== false);
    setAutoWelcome(user.assistantSettings?.autoWelcome !== false);
    setContinuousVoice(user.assistantSettings?.continuousVoice !== false);
    setPhoneNotifyEnabled(Boolean(user.assistantSettings?.phoneNotifyEnabled));
    setPhoneNumber(user.assistantSettings?.phoneNumber || '');
    setPhoneSmsCount(user.assistantSettings?.phoneSmsCount || 3);
    setPhoneVoiceCallEnabled(user.assistantSettings?.phoneVoiceCallEnabled !== false);
    setNtfyTopic(user.assistantSettings?.ntfyTopic || '');
    setTelegramBotToken(user.assistantSettings?.telegramBotToken || '');
    setTelegramChatId(user.assistantSettings?.telegramChatId || '');
    setCustomInstructions(user.assistantSettings?.customInstructions || '');
  }, [user]);

  useEffect(() => {
    const desktop = typeof window !== 'undefined' ? window.nexusDesktop : null;
    if (desktop?.getAutoStart) {
      desktop.getAutoStart().then((enabled) => setWindowsAutoStart(Boolean(enabled))).catch(() => {});
    }
    const fetchPhoneLink = () => {
      settingsService.getPhoneLink().then(setPhoneLinkData).catch(() => {});
    };
    fetchPhoneLink();
    const timer = setInterval(fetchPhoneLink, 10000);
    return () => clearInterval(timer);
  }, []);

  const runPhoneRemoteControl = async (payload, label) => {
    try {
      const res = await settingsService.sendPhoneCommand(payload);
      setLastPhoneAction(label || res.message);
      if (res.connectedPhones) {
        setPhoneLinkData((prev) => (prev ? { ...prev, connectedPhones: res.connectedPhones } : prev));
      }
      showToast(res.message, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Phone command failed.'), 'error');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsService.update({
        name,
        avatar,
        preferredLanguage,
        assistantSettings: {
          personality,
          voiceEnabled,
          voiceName,
          voiceRate: Number(voiceRate),
          voicePitch: Number(voicePitch),
          streamingEnabled,
          autoWelcome,
          continuousVoice,
          phoneNotifyEnabled,
          phoneNumber,
          phoneSmsCount: Number(phoneSmsCount),
          phoneVoiceCallEnabled,
          ntfyTopic,
          telegramBotToken,
          telegramChatId,
          customInstructions,
        },
      });
      if (typeof window !== 'undefined' && window.nexusDesktop?.setAutoStart) {
        await window.nexusDesktop.setAutoStart(windowsAutoStart);
      }
      setUser(res.user);
      showToast('Settings updated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearData = async () => {
    if (!clearScope) return;
    setClearing(true);
    try {
      const res = await settingsService.clearData(clearScope);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not clear personal data.'), 'error');
    } finally {
      setClearing(false);
      setClearScope(null);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeletingAccount(true);
    try {
      await settingsService.deleteAccount(deletePassword, deleteConfirmText);
      await logout();
      showToast('Your account has been permanently deleted.', 'info');
      navigate('/register');
    } catch (err) {
      showToast(getErrorMessage(err, 'Account deletion failed.'), 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
          <Settings className="w-6 h-6 text-[#00D9FF]" />
          JARVIS Settings & Privacy
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Customize your profile, AI personality, voice preferences, and personal data controls.
        </p>
      </div>

      {/* Main Preferences Form */}
      <form onSubmit={handleSave} className="jarvis-glass rounded-2xl p-6 space-y-5">
        <h2 className="font-display font-semibold text-white">Profile & Assistant Behavior</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">Display Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="jarvis-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">Preferred Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="jarvis-input"
            >
              <option value="Bangla & English">Bangla & English (Bilingual)</option>
              <option value="Bangla">Bangla (বাংলা)</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Arabic">Arabic</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">Avatar URL (optional)</label>
            <input
              type="url"
              value={avatar}
              onChange={(e) => setAvatar(e.target.value)}
              placeholder="https://..."
              className="jarvis-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">AI Personality</label>
            <select
              value={personality}
              onChange={(e) => setPersonality(e.target.value)}
              className="jarvis-input"
            >
              {PERSONALITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#94A3B8] mb-1">
            Custom Assistant Instructions
          </label>
          <textarea
            rows={2}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="Optional standing instructions for JARVIS..."
            className="jarvis-input"
          />
        </div>

        {/* Voice & Streaming */}
        <div className="pt-4 border-t border-white/10 space-y-4">
          <h3 className="font-display font-semibold text-white text-sm">Voice & Streaming</h3>

          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Enable Voice Output (Text-to-Speech)
            </label>

            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={streamingEnabled}
                onChange={(e) => setStreamingEnabled(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Enable Real-Time Streaming Responses
            </label>

            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={autoWelcome}
                onChange={(e) => setAutoWelcome(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Automatic Welcome Voice on Startup
            </label>

            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={continuousVoice}
                onChange={(e) => setContinuousVoice(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Continuous Two-Way Voice Conversation
            </label>

            {typeof window !== 'undefined' && window.nexusDesktop?.isDesktop && (
              <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={windowsAutoStart}
                  onChange={(e) => setWindowsAutoStart(e.target.checked)}
                  className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
                />
                Launch Personal Assistant on Windows Login
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">Speech Voice</label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="jarvis-input"
              >
                <option value="">System Default</option>
                {voice.voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Voice Speed ({voiceRate}x)
              </label>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.1"
                value={voiceRate}
                onChange={(e) => setVoiceRate(Number(e.target.value))}
                className="w-full accent-[#00D9FF]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  voice.speak(`Hello ${name}. I am your personal assistant. Voice calibration is complete.`)
                }
                className="jarvis-btn-secondary"
              >
                <Volume2 className="w-4 h-4 text-[#00D9FF]" />
                Test English
              </button>
              <button
                type="button"
                onClick={() =>
                  voice.speak(`হ্যালো ${name}, আমি আপনার পার্সোনাল অ্যাসিস্ট্যান্ট। বাংলা ভয়েস সঠিকভাবে কাজ করছে।`)
                }
                className="jarvis-btn-secondary"
              >
                <Volume2 className="w-4 h-4 text-[#22C55E]" />
                Test Bangla
              </button>
            </div>
          </div>

          {voice.voiceError && (
            <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {voice.voiceError}
            </p>
          )}
        </div>

        {/* Phone Message & Alarm Notifications */}
        <div className="pt-4 border-t border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-semibold text-white text-sm flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#00D9FF]" />
              Phone Message &amp; Alarm System
            </h3>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={phoneNotifyEnabled}
                onChange={(e) => setPhoneNotifyEnabled(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Send Task &amp; Note Alarms to Phone
            </label>
          </div>

          {/* Direct Zero-App Phone Browser Sync + Conditional Live Phone UI */}
          <div className="rounded-2xl bg-[#0D1424]/80 border border-[#00D9FF]/25 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#00D9FF]">
                Phone UI &amp; Direct Web Link (ফোনে কোনো অ্যাপ ইনস্টল ছাড়াই)
              </p>
              <div className="flex items-center gap-2">
                {(phoneLinkData?.connectedCount || 0) > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 px-2.5 py-0.5 text-[11px] font-mono text-[#22C55E]">
                    <Wifi className="w-3 h-3" />
                    {phoneLinkData.connectedCount} Device Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#94A3B8]">
                    <WifiOff className="w-3 h-3" />
                    No Device Connected
                  </span>
                )}
                {phoneLinkData?.pushSubscribersCount > 0 && (
                  <span className="text-[11px] font-mono text-[#00D9FF]">
                    • Push: {phoneLinkData.pushSubscribersCount}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => settingsService.getPhoneLink().then(setPhoneLinkData).catch(() => {})}
                  title="Refresh phone status"
                  className="p-1 rounded-lg border border-white/10 text-[#94A3B8] hover:text-white"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Connection Link (always shown so user can connect 1 or more phones) */}
            <div className="space-y-2">
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                আপনার ফোন একই Wi-Fi-তে রেখে নিচের লিংকটি ফোনের Chrome/Safari ব্রাউজারে খুলে{' '}
                <strong>Grant Phone Access &amp; Activate</strong> চাপুন — ফোন কানেক্ট হলেই নিচে Phone UI এবং কন্ট্রোল দেখাবে।
              </p>
              {phoneLinkData?.urls?.[0] && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={phoneLinkData.urls[0]}
                    className="jarvis-input py-1.5 text-xs font-mono flex-1 min-w-[180px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(phoneLinkData.urls[0]);
                      setCopiedPhoneLink(true);
                      setTimeout(() => setCopiedPhoneLink(false), 1800);
                      showToast('Phone link copied!', 'success');
                    }}
                    className="jarvis-btn-secondary py-1.5 px-3 text-xs shrink-0"
                  >
                    {copiedPhoneLink ? (
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedPhoneLink ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={phoneLinkData.urls[0]}
                    target="_blank"
                    rel="noreferrer"
                    className="jarvis-btn-secondary py-1.5 px-3 text-xs shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#00D9FF]" />
                    Open Phone Link
                  </a>
                </div>
              )}
            </div>

            {/* Show Interactive Phone UI ONLY when at least 1 phone is connected */}
            {(phoneLinkData?.connectedCount || 0) > 0 && (
              <div className="pt-3 border-t border-white/10 space-y-4">
                {phoneLinkData?.connectedPhones?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {phoneLinkData.connectedPhones.map((p, idx) => (
                      <span
                        key={p.clientId}
                        className="rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/35 px-2.5 py-1 text-[11px] font-mono text-[#22C55E]"
                      >
                        #{idx + 1} {p.deviceName}
                        {p.battery !== null && p.battery !== undefined ? ` • ${p.battery}%` : ''}
                        {p.micReady ? ' • Mic Ready' : ''}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Interactive Phone Device Frame UI */}
              <div className="md:col-span-5 flex justify-center">
                <div className="w-full max-w-[265px] rounded-[1.9rem] border-2 border-[#00D9FF]/50 bg-[#050912] p-3 shadow-[0_0_32px_rgba(0,217,255,0.2)] space-y-2.5">
                  {/* Top Phone Notch & Status Bar */}
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#94A3B8] px-1">
                    <span className="inline-flex items-center gap-1">
                      {phoneLinkData?.connectedCount > 0 ? (
                        <Wifi className="w-3 h-3 text-[#22C55E]" />
                      ) : (
                        <WifiOff className="w-3 h-3 text-[#94A3B8]" />
                      )}
                      {phoneLinkData?.connectedCount > 0 ? 'LIVE' : 'STANDBY'}
                    </span>
                    <div className="w-10 h-1.5 rounded-full bg-white/15" />
                    <span className="inline-flex items-center gap-0.5 text-[#00D9FF]">
                      <Battery className="w-3 h-3" />
                      {phoneLinkData?.connectedPhones?.[0]?.battery !== null &&
                      phoneLinkData?.connectedPhones?.[0]?.battery !== undefined
                        ? `${phoneLinkData.connectedPhones[0].battery}%`
                        : '--'}
                    </span>
                  </div>

                  {/* Interactive Phone Screen Body */}
                  <div className="rounded-2xl bg-[#0D1424]/95 border border-white/10 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-xl bg-[#00D9FF]/15 border border-[#00D9FF]/40 flex items-center justify-center text-[#00D9FF] shrink-0">
                          <Smartphone className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-white truncate">
                            {phoneLinkData?.connectedPhones?.[0]?.deviceName || 'Phone Companion'}
                          </p>
                          <p className="text-[10px] text-[#94A3B8] truncate">
                            {lastPhoneAction ||
                              (phoneLinkData?.connectedCount > 0
                                ? 'Ready for Remote Control'
                                : 'Open link on phone')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'sync-status' }, 'Status synced')}
                        title="Sync phone telemetry"
                        className="p-1 rounded-lg bg-white/5 text-[#00D9FF] hover:bg-[#00D9FF]/15"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Direct Touch-Style Control Grid inside Phone Screen */}
                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'ring' }, 'Ringing phone...')}
                        className="rounded-xl bg-[#00D9FF]/15 border border-[#00D9FF]/35 py-2 px-1 text-[#00D9FF] hover:bg-[#00D9FF]/25 flex flex-col items-center gap-1"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Ring
                      </button>
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'vibrate' }, 'Phone vibrated')}
                        className="rounded-xl bg-[#7C3AED]/15 border border-[#7C3AED]/35 py-2 px-1 text-purple-300 hover:bg-[#7C3AED]/25 flex flex-col items-center gap-1"
                      >
                        <Vibrate className="w-3.5 h-3.5" />
                        Vibrate
                      </button>
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'chime' }, 'Chime played')}
                        className="rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/35 py-2 px-1 text-[#22C55E] hover:bg-[#22C55E]/25 flex flex-col items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Sound
                      </button>
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'start-mic' }, 'Phone mic triggered')}
                        className="rounded-xl bg-white/5 border border-white/15 py-2 px-1 text-white hover:border-[#00D9FF]/45 flex flex-col items-center gap-1"
                      >
                        <Mic className="w-3.5 h-3.5 text-[#22C55E]" />
                        Mic
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !phoneWakeLock;
                          setPhoneWakeLock(next);
                          runPhoneRemoteControl(
                            { action: 'wake-lock', enabled: next },
                            next ? 'Screen awake ON' : 'Screen awake OFF'
                          );
                        }}
                        className={`rounded-xl border py-2 px-1 flex flex-col items-center gap-1 ${
                          phoneWakeLock
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            : 'bg-white/5 border-white/15 text-[#94A3B8]'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" />
                        Awake
                      </button>
                      <button
                        type="button"
                        onClick={() => runPhoneRemoteControl({ action: 'stop' }, 'Alarm stopped')}
                        className="rounded-xl bg-red-500/15 border border-red-500/35 py-2 px-1 text-red-300 hover:bg-red-500/25 flex flex-col items-center gap-1"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Stop
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runPhoneRemoteControl({ action: 'get-location' }, 'GPS requested')
                        }
                        className="rounded-xl bg-[#00D9FF]/10 border border-[#00D9FF]/30 py-2 px-1 text-[#00D9FF] hover:bg-[#00D9FF]/20 flex flex-col items-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        GPS
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextTorch = !phoneTorchOn;
                          setPhoneTorchOn(nextTorch);
                          runPhoneRemoteControl(
                            { action: 'torch', enabled: nextTorch },
                            nextTorch ? 'Torch ON' : 'Torch OFF'
                          );
                        }}
                        className={`rounded-xl border py-2 px-1 flex flex-col items-center gap-1 ${
                          phoneTorchOn
                            ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                            : 'bg-white/5 border-white/15 text-[#94A3B8]'
                        }`}
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        Torch
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runPhoneRemoteControl({ action: 'capture-photo' }, 'Snapshot requested')
                        }
                        className="rounded-xl bg-[#7C3AED]/15 border border-[#7C3AED]/30 py-2 px-1 text-purple-300 hover:bg-[#7C3AED]/25 flex flex-col items-center gap-1"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Camera
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1 text-[9px] font-mono">
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[#94A3B8]">
                        Mic:{' '}
                        {phoneLinkData?.connectedPhones?.[0]?.micReady ? 'Ready' : 'Prompt'}
                      </span>
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[#94A3B8]">
                        Push: {phoneLinkData?.pushSubscribersCount > 0 ? 'Active' : 'Off'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Phone Controls */}
              <div className="md:col-span-7 space-y-3">
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  বামের Phone UI বাটন এবং নিচের কন্ট্রোল থেকে কানেক্টেড ফোন ({phoneLinkData.connectedCount} Device Connected) নিয়ন্ত্রণ করুন:
                </p>

                {/* Quick Bangla Voice Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।',
                    'দয়া করে ফোনটি হাতে নিন।',
                    'হ্যালো, কেমন আছেন?',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        runPhoneRemoteControl({ action: 'speak', message: preset }, 'Spoke Bangla preset')
                      }
                      className="rounded-lg border border-[#00D9FF]/25 bg-[#070B14] px-2.5 py-1 text-[11px] text-[#00D9FF] hover:border-[#00D9FF]/60"
                    >
                      🔊 {preset.slice(0, 26)}...
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={remotePhoneMsg}
                    onChange={(e) => setRemotePhoneMsg(e.target.value)}
                    placeholder="ফোনে বাংলা/ইংরেজি ভয়েস মেসেজ পাঠান..."
                    className="jarvis-input py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!remotePhoneMsg.trim()}
                    onClick={async () => {
                      const msg = remotePhoneMsg.trim();
                      setRemotePhoneMsg('');
                      await runPhoneRemoteControl({ action: 'speak', message: msg }, 'Voice sent');
                    }}
                    className="jarvis-btn-primary py-1.5 px-3 text-xs shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Speak
                  </button>
                </div>

                {/* Volume Slider */}
                <div className="flex items-center gap-3 pt-1">
                  <span className="text-[11px] font-mono text-[#94A3B8] shrink-0">
                    Phone Vol: {phoneVolume}%
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={phoneVolume}
                    onChange={(e) => setPhoneVolume(Number(e.target.value))}
                    onMouseUp={() =>
                      runPhoneRemoteControl({ action: 'set-volume', volume: phoneVolume }, `Vol ${phoneVolume}%`)
                    }
                    onTouchEnd={() =>
                      runPhoneRemoteControl({ action: 'set-volume', volume: phoneVolume }, `Vol ${phoneVolume}%`)
                    }
                    className="w-full accent-[#00D9FF]"
                  />
                </div>

                {/* Send Clipboard & Open URL / Dial Number on Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={phoneClipboardText}
                      onChange={(e) => setPhoneClipboardText(e.target.value)}
                      placeholder="Send text to phone clipboard..."
                      className="jarvis-input py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!phoneClipboardText.trim()}
                      onClick={async () => {
                        const txt = phoneClipboardText.trim();
                        setPhoneClipboardText('');
                        await runPhoneRemoteControl({ action: 'clipboard', text: txt }, 'Clipboard sent');
                      }}
                      className="jarvis-btn-secondary py-1.5 px-2.5 text-xs shrink-0"
                      title="Copy to phone clipboard"
                    >
                      <Clipboard className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={phoneUrlToOpen}
                      onChange={(e) => setPhoneUrlToOpen(e.target.value)}
                      placeholder="Open URL or tel:+8801..."
                      className="jarvis-input py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!phoneUrlToOpen.trim()}
                      onClick={async () => {
                        const u = phoneUrlToOpen.trim();
                        setPhoneUrlToOpen('');
                        await runPhoneRemoteControl({ action: 'open-url', url: u }, 'Link sent to phone');
                      }}
                      className="jarvis-btn-secondary py-1.5 px-2.5 text-xs shrink-0"
                      title="Open URL or dial on phone"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Phone Location & Camera Snapshot Results */}
                {(phoneLinkData?.connectedPhones?.[0]?.location ||
                  phoneLinkData?.connectedPhones?.[0]?.lastPhoto) && (
                  <div className="rounded-xl bg-[#070B14] border border-white/10 p-3 flex flex-wrap items-center gap-3">
                    {phoneLinkData.connectedPhones[0].location && (
                      <a
                        href={`https://maps.google.com/?q=${phoneLinkData.connectedPhones[0].location.lat},${phoneLinkData.connectedPhones[0].location.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-[#00D9FF] hover:underline"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        GPS: {phoneLinkData.connectedPhones[0].location.lat},{' '}
                        {phoneLinkData.connectedPhones[0].location.lng}
                      </a>
                    )}
                    {phoneLinkData.connectedPhones[0].lastPhoto && (
                      <img
                        src={phoneLinkData.connectedPhones[0].lastPhoto}
                        alt="Phone camera snapshot"
                        className="w-24 h-18 rounded-lg border border-[#00D9FF]/30 object-cover"
                      />
                    )}
                  </div>
                )}

                <p className="text-[11px] text-[#94A3B8]/85">
                  নোট: ওয়েব ব্রাউজার দিয়ে স্পিকার, অ্যালার্ম, ভাইব্রেশন, বাংলা ভয়েস, মাইক, GPS লোকেশন, ক্যামেরা/টর্চ (HTTPS-এ), ক্লিপবোর্ড ও লিংক/ডায়ালার কন্ট্রোল করা যায়। ফোনের সিস্টেম Wi-Fi/ব্লুটুথ/সাইলেন্ট মোড বা অন্য অ্যাপ কন্ট্রোল করতে চাইলে আলাদা Android Native App বা Termux/ADB ব্রিজ প্রয়োজন।
                </p>
              </div>
            </div>
              </div>
            )}
          </div>

          {/* Personal Phone Number for Cellular SMS & Bangla Voice Call */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Phone Number (with country code, e.g. +8801XXXXXXXXX)
              </label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+8801XXXXXXXXX"
                className="jarvis-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Messages per Alarm
              </label>
              <select
                value={phoneSmsCount}
                onChange={(e) => setPhoneSmsCount(Number(e.target.value))}
                className="jarvis-input"
              >
                <option value={2}>2 Messages</option>
                <option value={3}>3 Messages</option>
                <option value={4}>4 Messages</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#F8FAFC]">
              <input
                type="checkbox"
                checked={phoneVoiceCallEnabled}
                onChange={(e) => setPhoneVoiceCallEnabled(e.target.checked)}
                className="rounded border-[#00D9FF]/40 bg-[#0D1424] text-[#00D9FF]"
              />
              Also Call Phone with Bangla Voice (requires Twilio in backend/.env)
            </label>
            <span className="font-mono">
              Twilio Gateway: {phoneLinkData?.twilioConfigured ? 'READY' : 'Not Configured'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Optional ntfy Topic (e.g. assistant-jakaria-4821)
              </label>
              <input
                type="text"
                value={ntfyTopic}
                onChange={(e) => setNtfyTopic(e.target.value)}
                placeholder="assistant-yourname-random"
                className="jarvis-input"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const slug = (name || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'user';
                  const rand = Math.floor(100000 + Math.random() * 900000);
                  setNtfyTopic(`assistant-${slug}-${rand}`);
                  setPhoneNotifyEnabled(true);
                }}
                className="jarvis-btn-secondary text-xs w-full"
              >
                Generate Topic
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Telegram Bot Token (optional)
              </label>
              <input
                type="password"
                value={telegramBotToken}
                onChange={(e) => setTelegramBotToken(e.target.value)}
                placeholder="123456:ABC-DEF..."
                className="jarvis-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Telegram Chat ID (optional)
              </label>
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Your Telegram numeric chat ID"
                className="jarvis-input"
              />
            </div>
          </div>

          <div className="flex justify-start">
            <button
              type="button"
              disabled={testingPhoneAlarm}
              onClick={async () => {
                setTestingPhoneAlarm(true);
                try {
                  const res = await settingsService.testPhoneAlarm({
                    phoneNumber,
                    phoneSmsCount,
                    phoneVoiceCallEnabled,
                    ntfyTopic,
                    telegramBotToken,
                    telegramChatId,
                  });
                  showToast(res.message || 'Test phone alarm sent!', 'success');
                } catch (err) {
                  showToast(getErrorMessage(err, 'Failed to send test phone alarm.'), 'error');
                } finally {
                  setTestingPhoneAlarm(false);
                }
              }}
              className="jarvis-btn-secondary text-xs"
            >
              <BellRing className="w-4 h-4 text-[#22C55E]" />
              {testingPhoneAlarm ? 'Sending...' : 'Send Test Phone Alarm'}
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button type="submit" disabled={saving} className="jarvis-btn-primary">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Data Management */}
      <section className="jarvis-glass rounded-2xl p-6 space-y-4">
        <h2 className="font-display font-semibold text-white">Memory & History Management</h2>
        <div className="flex flex-wrap gap-3">
          <Link to="/memory" className="jarvis-btn-secondary">
            <Brain className="w-4 h-4 text-purple-400" />
            Manage Memories
          </Link>
          <Link to="/chat" className="jarvis-btn-secondary">
            <MessageSquare className="w-4 h-4 text-[#00D9FF]" />
            Manage Chat History
          </Link>
          <button
            type="button"
            onClick={() => setClearScope('conversations')}
            className="jarvis-btn-danger"
          >
            <Trash2 className="w-4 h-4" />
            Clear Chat History
          </button>
          <button
            type="button"
            onClick={() => setClearScope('all')}
            className="jarvis-btn-danger"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Personal Data
          </button>
        </div>
      </section>

      {/* Danger Zone: Delete Account */}
      <form
        onSubmit={handleDeleteAccount}
        className="jarvis-glass rounded-2xl p-6 border-red-500/35 space-y-4"
      >
        <div className="flex items-center gap-2 text-red-400">
          <AlertOctagon className="w-5 h-5" />
          <h2 className="font-display font-semibold">Delete Account Permanently</h2>
        </div>
        <p className="text-xs text-[#94A3B8]">
          This permanently erases your profile, conversations, memories, tasks, notes, and uploaded files.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            required
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            placeholder="Current password"
            className="jarvis-input"
          />
          <input
            type="text"
            required
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder='Type "DELETE" to confirm'
            className="jarvis-input"
          />
        </div>

        <button
          type="submit"
          disabled={deletingAccount || deleteConfirmText !== 'DELETE'}
          className="jarvis-btn-danger"
        >
          {deletingAccount ? 'Deleting Account...' : 'Permanently Delete Account'}
        </button>
      </form>

      <ConfirmModal
        open={Boolean(clearScope)}
        title="Confirm Data Removal"
        message={
          clearScope === 'all'
            ? 'This will permanently delete all your conversations, memories, tasks, notes, and uploaded files. Your account login remains active.'
            : 'This will permanently delete all saved conversations.'
        }
        confirmLabel="Yes, Clear Data"
        loading={clearing}
        onConfirm={handleClearData}
        onCancel={() => setClearScope(null)}
      />
    </div>
  );
}
