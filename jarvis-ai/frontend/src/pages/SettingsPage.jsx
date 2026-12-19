import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Settings, Save, Volume2, Trash2, AlertOctagon, Brain, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { settingsService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import ConfirmModal from '../components/ConfirmModal';

const PERSONALITIES = [
  { value: 'professional', label: 'Professional JARVIS (Balanced & Executive)' },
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
    setCustomInstructions(user.assistantSettings?.customInstructions || '');
  }, [user]);

  useEffect(() => {
    const desktop = typeof window !== 'undefined' ? window.nexusDesktop : null;
    if (!desktop?.getAutoStart) return;
    desktop.getAutoStart().then((enabled) => setWindowsAutoStart(Boolean(enabled))).catch(() => {});
  }, []);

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
                Launch NEXUS AI on Windows Login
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
