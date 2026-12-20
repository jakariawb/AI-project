import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Smartphone,
  Volume2,
  UserPlus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  MessageSquare,
  AudioLines,
  Radio,
  Square,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { phoneMessagingService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { startWavRecorder } from '../utils/audioVad';
import {
  isConfirmationPhrase,
  isCancellationPhrase,
  buildConfirmationPrompt,
} from '../utils/phoneMessagingHelper';
import JarvisOrb from '../components/JarvisOrb';

const CHANNELS = [
  { value: 'auto', label: 'Auto (Best Available)' },
  { value: 'phone_link', label: 'Phone Link (Zero-App Web)' },
  { value: 'telegram', label: 'Telegram Bot (Text + Audio)' },
  { value: 'ntfy', label: 'ntfy Push (Text + Audio Attachment)' },
  { value: 'whatsapp', label: 'WhatsApp (Twilio API)' },
  { value: 'sms', label: 'Twilio SMS (Phone Number)' },
];

export default function VoiceToPhonePage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [contacts, setContacts] = useState([]);
  const [history, setHistory] = useState([]);
  const [commandInput, setCommandInput] = useState('');
  const [speechLang, setSpeechLang] = useState('bn-BD');
  const [handsFreeConfirm, setHandsFreeConfirm] = useState(true);

  // Preview / confirmation draft state
  const [draft, setDraft] = useState(null); // { rawCommand, contactId, recipientName, messageText, mode, audioSource, channel, language, audioUrl, audioFileName }
  const [parsing, setParsing] = useState(false);
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [sending, setSending] = useState(false);
  const [awaitingVoiceConfirm, setAwaitingVoiceConfirm] = useState(false);
  const [awaitingTextBody, setAwaitingTextBody] = useState(false);

  // Add Contact form state
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactTelegram, setNewContactTelegram] = useState('');
  const [newContactNtfy, setNewContactNtfy] = useState('');
  const [newContactChannel, setNewContactChannel] = useState('auto');

  const voiceHandlerRef = useRef(null);
  const draftRef = useRef(draft);
  const awaitingConfirmRef = useRef(awaitingVoiceConfirm);
  const awaitingTextBodyRef = useRef(awaitingTextBody);
  const recorderRef = useRef(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    awaitingConfirmRef.current = awaitingVoiceConfirm;
  }, [awaitingVoiceConfirm]);

  useEffect(() => {
    awaitingTextBodyRef.current = awaitingTextBody;
  }, [awaitingTextBody]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel?.();
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [cRes, hRes] = await Promise.all([
        phoneMessagingService.listContacts(),
        phoneMessagingService.history(),
      ]);
      setContacts(cRes.contacts || []);
      setHistory(hRes.logs || []);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load phone messaging data.'), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

  const handleGeneratePreviewAudio = useCallback(
    async (textToSpeak, lang = 'auto') => {
      if (!String(textToSpeak || '').trim()) return null;
      setGeneratingAudio(true);
      try {
        const res = await phoneMessagingService.previewAudio({
          text: String(textToSpeak).trim(),
          lang,
        });
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                audioFileName: res.audioFileName,
                audioUrl: res.audioUrl,
                audioSource: 'tts',
              }
            : prev
        );
        return res;
      } catch (err) {
        showToast(getErrorMessage(err, 'Could not generate voice audio preview.'), 'error');
        return null;
      } finally {
        setGeneratingAudio(false);
      }
    },
    [showToast]
  );

  const handleConfirmSend = useCallback(
    async (overrideDraft = null) => {
      const active = overrideDraft || draftRef.current;
      if (!active || sending) return;
      if (!active.messageText?.trim() && !active.audioFileName) return;

      setSending(true);
      setAwaitingVoiceConfirm(false);
      setAwaitingTextBody(false);
      try {
        const res = await phoneMessagingService.send({
          contactId: active.contactId,
          recipientName: active.recipientName,
          rawCommand: active.rawCommand,
          messageText: active.messageText?.trim() || 'Recorded voice message',
          mode: active.mode,
          audioSource: active.audioSource || 'none',
          channel: active.channel,
          language: active.language,
          audioFileName: active.audioFileName || '',
          confirmed: true,
        });
        showToast(
          `Message ${res.log?.status || 'sent'} via ${res.log?.channel || active.channel}!`,
          'success'
        );
        setDraft(null);
        setCommandInput('');
        await loadData();
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(
            active.language === 'bn'
              ? `${active.recipientName}-এর ফোনে মেসেজ পাঠানো হয়েছে।`
              : `Message sent to ${active.recipientName}.`
          );
        }
      } catch (err) {
        showToast(getErrorMessage(err, 'Failed to deliver phone message.'), 'error');
        await loadData();
      } finally {
        setSending(false);
      }
    },
    [sending, showToast, loadData, user?.assistantSettings?.voiceEnabled, voice]
  );

  const promptVoiceConfirmation = useCallback(
    async (activeDraft) => {
      if (!activeDraft || !handsFreeConfirm || user?.assistantSettings?.voiceEnabled === false) return;
      setAwaitingVoiceConfirm(true);
      awaitingConfirmRef.current = true;
      const promptText = buildConfirmationPrompt(activeDraft);
      await voice.speak(promptText);
      if (awaitingConfirmRef.current) {
        voice.startListening();
      }
    },
    [handsFreeConfirm, user?.assistantSettings?.voiceEnabled, voice]
  );

  const uploadAndAttachRecording = useCallback(
    async (wavBlob, targetDraft) => {
      if (!wavBlob) return;
      setGeneratingAudio(true);
      try {
        const res = await phoneMessagingService.uploadRecordedAudio(wavBlob, speechLang);
        const baseDraft = targetDraft || draftRef.current || {
          rawCommand: 'Recorded voice message',
          contactId: contacts[0]?._id || null,
          recipientName: contacts[0]?.name || 'My Phone',
          messageText: res.transcript || 'Recorded voice message',
          mode: 'voice',
          audioSource: 'recorded',
          channel: 'auto',
          language: speechLang.startsWith('en') ? 'en' : 'bn',
        };
        const updatedDraft = {
          ...baseDraft,
          mode: 'voice',
          audioSource: 'recorded',
          audioFileName: res.audioFileName,
          audioUrl: res.audioUrl,
          messageText: res.transcript || baseDraft.messageText || 'Recorded voice message',
        };
        setDraft(updatedDraft);
        await promptVoiceConfirmation(updatedDraft);
      } catch (err) {
        showToast(getErrorMessage(err, 'Failed to upload recorded voice message.'), 'error');
      } finally {
        setGeneratingAudio(false);
      }
    },
    [speechLang, contacts, promptVoiceConfirmation, showToast]
  );

  const startVoiceMessageRecording = useCallback(
    async ({ autoStopOnSilence = true, targetDraft = null } = {}) => {
      voice.stopListening();
      voice.stopSpeaking();
      setIsRecordingClip(true);
      try {
        recorderRef.current = await startWavRecorder({
          autoStopOnSilence,
          onComplete: async (wavBlob) => {
            setIsRecordingClip(false);
            recorderRef.current = null;
            await uploadAndAttachRecording(wavBlob, targetDraft);
          },
          onError: (err) => {
            setIsRecordingClip(false);
            recorderRef.current = null;
            showToast(err.message || 'Could not detect voice input.', 'warning');
          },
        });
      } catch (err) {
        setIsRecordingClip(false);
        showToast(err.message || 'Unable to access microphone for voice recording.', 'error');
      }
    },
    [voice, uploadAndAttachRecording, showToast]
  );

  const stopManualRecording = useCallback(() => {
    recorderRef.current?.stop?.();
  }, []);

  const handleParseCommand = async (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean || parsing) return;

    setParsing(true);
    setCommandInput(clean);
    try {
      const res = await phoneMessagingService.parseVoice({
        transcript: clean,
        lang: speechLang,
      });

      const p = res.parsed || {};
      const nextDraft = {
        rawCommand: clean,
        contactId: p.matchedContactId || contacts[0]?._id || null,
        recipientName: p.recipientName || contacts[0]?.name || 'My Phone',
        messageText: p.messageText || '',
        mode: p.mode === 'voice' ? 'voice' : 'text',
        audioSource: p.mode === 'voice' ? 'tts' : 'none',
        channel: p.resolvedChannel || p.channel || 'auto',
        language: p.language || 'auto',
        audioFileName: '',
        audioUrl: '',
      };

      setDraft(nextDraft);

      // Two-turn voice message flow: user said "send a voice message to X" without giving the audio yet
      if (p.needsMessageContent && nextDraft.mode === 'voice') {
        if (user?.assistantSettings?.voiceEnabled !== false) {
          const askRecord =
            nextDraft.language === 'bn'
              ? `ঠিক আছে! তোমার ${nextDraft.recipientName}-এর জন্য কী ভয়েস মেসেজ পাঠাতে চাও? এখন বলো, আমি রেকর্ড করছি।`
              : `Okay! Speak the voice message you want me to record for ${nextDraft.recipientName}.`;
          await voice.speak(askRecord);
        }
        await startVoiceMessageRecording({ autoStopOnSilence: true, targetDraft: nextDraft });
        return;
      }

      // Two-turn text flow: user said "send a message to X" without content
      if (p.needsMessageContent && nextDraft.mode === 'text') {
        setAwaitingTextBody(true);
        awaitingTextBodyRef.current = true;
        if (user?.assistantSettings?.voiceEnabled !== false) {
          const askText =
            nextDraft.language === 'bn'
              ? `ঠিক আছে! তোমার ${nextDraft.recipientName}-কে কী মেসেজ লিখতে চাও বলো?`
              : `Sure! What message would you like to send to ${nextDraft.recipientName}?`;
          await voice.speak(askText);
          voice.startListening();
        }
        return;
      }

      if (nextDraft.mode === 'voice') {
        const audioRes = await handleGeneratePreviewAudio(nextDraft.messageText, nextDraft.language);
        if (audioRes) {
          nextDraft.audioFileName = audioRes.audioFileName;
          nextDraft.audioUrl = audioRes.audioUrl;
          nextDraft.audioSource = 'tts';
        }
      }

      await promptVoiceConfirmation(nextDraft);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not parse voice command.'), 'error');
    } finally {
      setParsing(false);
    }
  };

  voiceHandlerRef.current = async (spoken) => {
    const clean = String(spoken || '').trim();
    if (!clean) return;

    if (awaitingTextBodyRef.current && draftRef.current) {
      setAwaitingTextBody(false);
      awaitingTextBodyRef.current = false;
      const filledDraft = { ...draftRef.current, messageText: clean };
      setDraft(filledDraft);
      await promptVoiceConfirmation(filledDraft);
      return;
    }

    if (awaitingConfirmRef.current && draftRef.current) {
      if (isConfirmationPhrase(clean)) {
        await handleConfirmSend(draftRef.current);
        return;
      }
      if (isCancellationPhrase(clean)) {
        setAwaitingVoiceConfirm(false);
        setDraft(null);
        showToast('Message cancelled.', 'info');
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(
            draftRef.current.language === 'bn'
              ? 'ঠিক আছে, মেসেজটি বাতিল করা হয়েছে।'
              : 'Okay, message cancelled.'
          );
        }
        return;
      }
    }

    await handleParseCommand(clean);
  };

  const handleCreateContact = async (e) => {
    e.preventDefault();
    if (!newContactName.trim()) return;
    try {
      await phoneMessagingService.createContact({
        name: newContactName.trim(),
        phoneNumber: newContactPhone.trim(),
        telegramChatId: newContactTelegram.trim(),
        ntfyTopic: newContactNtfy.trim(),
        preferredChannel: newContactChannel,
      });
      setNewContactName('');
      setNewContactPhone('');
      setNewContactTelegram('');
      setNewContactNtfy('');
      setShowAddContact(false);
      showToast('Contact saved.', 'success');
      loadData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save contact.'), 'error');
    }
  };

  const orbState = isRecordingClip || voice.isListening
    ? 'listening'
    : parsing || sending || generatingAudio
    ? 'thinking'
    : voice.isSpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Smartphone className="w-6 h-6 text-[#00D9FF]" />
            Voice-to-Phone Messaging
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Speak natural Bangla or English commands to send text or Python-synthesized voice audio messages to your phone.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value)}
            className="jarvis-input py-2 text-xs w-40"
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
            onClick={() => setShowAddContact((v) => !v)}
            className="jarvis-btn-secondary py-2 px-3 text-xs"
          >
            <UserPlus className="w-4 h-4 text-[#00D9FF]" />
            Add Contact
          </button>
        </div>
      </div>

      {/* Contacts Quick Strip + Add Contact Form */}
      <section className="jarvis-glass rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-white">Smartphone Contacts</h2>
          <span className="text-xs text-[#94A3B8]">{contacts.length} saved</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {contacts.map((c) => {
            const selected = draft?.contactId === c._id;
            return (
              <div
                key={c._id}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
                  selected
                    ? 'bg-[#00D9FF]/20 border-[#00D9FF]/60 text-white'
                    : 'bg-[#0D1424]/80 border-white/10 text-[#94A3B8]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (draft) {
                      setDraft((prev) => ({
                        ...prev,
                        contactId: c._id,
                        recipientName: c.name,
                      }));
                    } else {
                      setCommandInput(`Send a voice message to ${c.name} saying `);
                    }
                  }}
                  className="font-medium hover:text-white"
                >
                  {c.name}
                  {c.isSelfPhone ? ' (My Phone)' : ''}
                </button>
                {!c.isSelfPhone && (
                  <button
                    type="button"
                    onClick={async () => {
                      await phoneMessagingService.deleteContact(c._id);
                      loadData();
                    }}
                    className="hover:text-red-400"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showAddContact && (
          <form onSubmit={handleCreateContact} className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              required
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              placeholder="Name (e.g. Mom)"
              className="jarvis-input py-2 text-xs"
            />
            <input
              type="tel"
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              placeholder="Phone (+8801...)"
              className="jarvis-input py-2 text-xs"
            />
            <input
              type="text"
              value={newContactTelegram}
              onChange={(e) => setNewContactTelegram(e.target.value)}
              placeholder="Telegram Chat ID"
              className="jarvis-input py-2 text-xs"
            />
            <input
              type="text"
              value={newContactNtfy}
              onChange={(e) => setNewContactNtfy(e.target.value)}
              placeholder="ntfy Topic"
              className="jarvis-input py-2 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={newContactChannel}
                onChange={(e) => setNewContactChannel(e.target.value)}
                className="jarvis-input py-2 text-xs"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch.value} value={ch.value}>
                    {ch.value}
                  </option>
                ))}
              </select>
              <button type="submit" className="jarvis-btn-primary py-2 px-3 text-xs shrink-0">
                Save
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main Voice Command Stage */}
      <section className="jarvis-glass rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
        <JarvisOrb
          state={orbState}
          size="md"
          voiceLevel={voice.audioLevel}
          voiceBands={voice.voiceBands}
          onClick={voice.isListening ? voice.stopListening : voice.startListening}
        />

        <div className="text-sm min-h-[24px]">
          {isRecordingClip ? (
            <p className="text-red-300 font-mono flex items-center gap-2">
              <Radio className="w-4 h-4 animate-pulse" />
              Recording your voice message audio clip... speak naturally!
            </p>
          ) : voice.isListening ? (
            <p className="text-[#22C55E] font-mono">
              {awaitingVoiceConfirm
                ? 'Listening for confirmation ("হ্যাঁ" / "পাঠাও" / "Confirm" or "Cancel")...'
                : awaitingTextBody
                ? 'Listening for the message text to send...'
                : voice.interimTranscript || 'Speak your message command (e.g. "আমার বন্ধুকে একটি মেসেজ পাঠাও...")'}
            </p>
          ) : parsing ? (
            <p className="text-purple-300 font-mono">Understanding recipient &amp; message with LLM...</p>
          ) : generatingAudio ? (
            <p className="text-[#00D9FF] font-mono">Processing voice audio file...</p>
          ) : sending ? (
            <p className="text-[#00D9FF] font-mono">Delivering message to smartphone...</p>
          ) : (
            <p className="text-[#94A3B8]">
              Click the mic or type a command to prepare a phone message
            </p>
          )}
        </div>

        {voice.voiceError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
            {voice.voiceError}
          </p>
        )}

        <div className="flex flex-wrap justify-center gap-2">
          {voice.isListening ? (
            <button type="button" onClick={voice.stopListening} className="jarvis-btn-danger text-xs">
              <MicOff className="w-4 h-4" />
              Stop Listening
            </button>
          ) : (
            <button type="button" onClick={voice.startListening} disabled={isRecordingClip} className="jarvis-btn-primary text-xs">
              <Mic className="w-4 h-4" />
              Speak Voice Command
            </button>
          )}

          {isRecordingClip ? (
            <button type="button" onClick={stopManualRecording} className="jarvis-btn-danger text-xs">
              <Square className="w-3.5 h-3.5" />
              Finish Voice Clip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startVoiceMessageRecording({ autoStopOnSilence: false, targetDraft: draft })}
              disabled={parsing || sending || generatingAudio}
              className="jarvis-btn-secondary text-xs"
            >
              <AudioLines className="w-4 h-4 text-[#00D9FF]" />
              Record Voice Message
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleParseCommand(commandInput);
          }}
          className="w-full max-w-2xl flex items-center gap-2 pt-2"
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder='e.g. "Send a voice message to My Phone saying I am on my way home"'
            className="jarvis-input text-sm"
          />
          <button
            type="submit"
            disabled={!commandInput.trim() || parsing}
            className="jarvis-btn-secondary shrink-0"
          >
            <Sparkles className="w-4 h-4 text-[#00D9FF]" />
            Prepare
          </button>
        </form>
      </section>

      {/* Message Preview & Explicit Confirmation Card */}
      {draft && (
        <section className="jarvis-glass rounded-2xl p-5 border-2 border-[#00D9FF]/50 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#00D9FF]" />
              Preview &amp; Confirm Before Sending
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Recipient</label>
              <select
                value={draft.contactId || ''}
                onChange={(e) => {
                  const chosen = contacts.find((c) => c._id === e.target.value);
                  setDraft((prev) => ({
                    ...prev,
                    contactId: e.target.value,
                    recipientName: chosen?.name || prev.recipientName,
                  }));
                }}
                className="jarvis-input py-2 text-xs"
              >
                {contacts.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Message Type</label>
              <select
                value={draft.mode}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  setDraft((prev) => ({ ...prev, mode: nextMode }));
                  if (nextMode === 'voice' && !draft.audioUrl) {
                    handleGeneratePreviewAudio(draft.messageText, draft.language);
                  }
                }}
                className="jarvis-input py-2 text-xs"
              >
                <option value="text">Text Message</option>
                <option value="voice">Voice Audio Message (MP3)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Delivery Channel</label>
              <select
                value={draft.channel}
                onChange={(e) => setDraft((prev) => ({ ...prev, channel: e.target.value }))}
                className="jarvis-input py-2 text-xs"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch.value} value={ch.value}>
                    {ch.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">Message Content</label>
            <textarea
              rows={2}
              value={draft.messageText}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, messageText: e.target.value, audioUrl: '', audioFileName: '' }))
              }
              className="jarvis-input text-sm"
            />
          </div>

          {draft.mode === 'voice' && (
            <div className="rounded-xl bg-[#0D1424]/80 border border-white/10 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#00D9FF] font-mono uppercase">
                  {draft.audioSource === 'recorded' ? 'Recorded Microphone Audio (WAV)' : 'Synthesized AI Voice (Python gTTS)'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={generatingAudio || isRecordingClip}
                    onClick={() => startVoiceMessageRecording({ autoStopOnSilence: true, targetDraft: draft })}
                    className="jarvis-btn-secondary py-1 px-2.5 text-xs"
                  >
                    <AudioLines className="w-3.5 h-3.5 text-[#22C55E]" />
                    Record Own Voice
                  </button>
                  <button
                    type="button"
                    disabled={generatingAudio || isRecordingClip || !draft.messageText?.trim()}
                    onClick={() => handleGeneratePreviewAudio(draft.messageText, draft.language)}
                    className="jarvis-btn-secondary py-1 px-2.5 text-xs"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[#00D9FF]" />
                    {generatingAudio ? 'Synthesizing...' : 'Generate AI Voice'}
                  </button>
                </div>
              </div>
              {draft.audioUrl ? (
                <audio controls src={draft.audioUrl} className="h-9 w-full" />
              ) : (
                <p className="text-xs text-[#94A3B8]">No audio clip yet — record your voice or generate AI voice.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setAwaitingVoiceConfirm(false);
                setAwaitingTextBody(false);
              }}
              className="jarvis-btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sending || isRecordingClip || (!draft.messageText.trim() && !draft.audioFileName)}
              onClick={() => handleConfirmSend()}
              className="jarvis-btn-primary text-xs"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Sending to Phone...' : 'Confirm & Send to Phone'}
            </button>
          </div>
        </section>
      )}

      {/* Delivery Status & History */}
      <section className="jarvis-glass rounded-2xl p-5 space-y-3">
        <h2 className="font-display font-semibold text-white">Delivery Status &amp; Message Log</h2>
        {history.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-4 text-center">
            No phone messages sent yet.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {history.map((log) => (
              <div
                key={log._id}
                className="rounded-xl bg-[#0D1424]/80 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white flex items-center gap-1">
                      {log.mode === 'voice' ? (
                        <AudioLines className="w-3.5 h-3.5 text-[#00D9FF]" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5 text-[#22C55E]" />
                      )}
                      {log.recipientName}
                    </span>
                    <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-[10px] text-[#00D9FF]">
                      {log.channel}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase ${
                        log.status === 'delivered'
                          ? 'bg-[#22C55E]/15 text-[#22C55E]'
                          : log.status === 'sent'
                          ? 'bg-[#00D9FF]/15 text-[#00D9FF]'
                          : log.status === 'failed'
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="text-[#E2E8F0]">{log.messageText}</p>
                  {log.errorMessage && (
                    <p className="text-red-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {log.errorMessage}
                    </p>
                  )}
                  {log.deliveryDetail && (
                    <p className="text-[#94A3B8] text-[11px]">{log.deliveryDetail}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {log.audioFileName && (
                    <audio
                      controls
                      src={`/api/phone-messaging/audio/${log.audioFileName}`}
                      className="h-8 w-44"
                    />
                  )}
                  <span className="text-[10px] font-mono text-[#94A3B8]">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
