import { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  AlertTriangle,
  Send,
  Languages,
  Radio,
  Sparkles,
  Smartphone,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { aiService, phoneMessagingService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { startWavRecorder } from '../utils/audioVad';
import {
  looksLikePhoneMessageCommand,
  isConfirmationPhrase,
  isCancellationPhrase,
  buildConfirmationPrompt,
} from '../utils/phoneMessagingHelper';
import JarvisOrb from '../components/JarvisOrb';
import VoiceWaveform from '../components/VoiceWaveform';
import MarkdownRenderer from '../components/MarkdownRenderer';

const WELCOME_SESSION_KEY = 'nexus_auto_welcome_done';

export default function VoicePage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [conversationId, setConversationId] = useState(null);
  const [exchanges, setExchanges] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState(user?.assistantSettings?.voiceName || '');
  const [speechLang, setSpeechLang] = useState('bn-BD');
  const [continuousMode, setContinuousMode] = useState(
    user?.assistantSettings?.continuousVoice !== false
  );
  const [autoAskIdle, setAutoAskIdle] = useState(true);
  const [conversationActive, setConversationActive] = useState(false);
  const [useVadMode, setUseVadMode] = useState(
    typeof window !== 'undefined' && Boolean(window.nexusDesktop?.isDesktop)
  );
  const [manualText, setManualText] = useState('');
  const [pendingPhoneDraft, setPendingPhoneDraft] = useState(null);
  const [awaitingPhoneTextBody, setAwaitingPhoneTextBody] = useState(false);
  const [recordingPhoneClip, setRecordingPhoneClip] = useState(false);

  const sendVoiceTurnRef = useRef(null);
  const handleIdleCheckInRef = useRef(null);
  const processingRef = useRef(false);
  const conversationActiveRef = useRef(false);
  const continuousModeRef = useRef(continuousMode);
  const autoAskIdleRef = useRef(autoAskIdle);
  const conversationIdRef = useRef(conversationId);
  const askedQuestionsRef = useRef([]);
  const lastActivityAtRef = useRef(Date.now());
  const welcomeTriggeredRef = useRef(false);
  const resumeTimeoutRef = useRef(null);
  const pendingPhoneDraftRef = useRef(pendingPhoneDraft);
  const awaitingPhoneTextBodyRef = useRef(awaitingPhoneTextBody);
  const phoneRecorderRef = useRef(null);

  useEffect(() => {
    pendingPhoneDraftRef.current = pendingPhoneDraft;
  }, [pendingPhoneDraft]);

  useEffect(() => {
    awaitingPhoneTextBodyRef.current = awaitingPhoneTextBody;
  }, [awaitingPhoneTextBody]);

  useEffect(() => {
    conversationActiveRef.current = conversationActive;
  }, [conversationActive]);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    autoAskIdleRef.current = autoAskIdle;
  }, [autoAskIdle]);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    if (user?.assistantSettings?.continuousVoice !== undefined) {
      setContinuousMode(user.assistantSettings.continuousVoice !== false);
    }
  }, [user?.assistantSettings?.continuousVoice]);

  const voice = useVoiceAssistant({
    voiceName: selectedVoice,
    voiceRate: user?.assistantSettings?.voiceRate || 1,
    voicePitch: user?.assistantSettings?.voicePitch || 1,
    voiceEnabled: user?.assistantSettings?.voiceEnabled !== false,
    recognitionLang: speechLang,
    continuousMode,
    isProcessing: processing,
    preferServerVad: useVadMode,
    onFinalTranscript: (spokenText) => {
      sendVoiceTurnRef.current?.(spokenText);
    },
  });

  const scheduleAutoListen = useCallback(
    (delayMs = 350) => {
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
      resumeTimeoutRef.current = setTimeout(() => {
        if (
          conversationActiveRef.current &&
          continuousModeRef.current &&
          !voice.isMuted &&
          !processingRef.current
        ) {
          voice.startListening();
        }
      }, delayMs);
    },
    [voice]
  );

  const dispatchPendingPhoneDraft = useCallback(
    async (draftToSend) => {
      if (!draftToSend) return;
      try {
        const res = await phoneMessagingService.send({
          contactId: draftToSend.contactId,
          recipientName: draftToSend.recipientName,
          rawCommand: draftToSend.rawCommand,
          messageText: draftToSend.messageText || 'Recorded voice message',
          mode: draftToSend.mode,
          audioSource: draftToSend.audioSource || 'none',
          channel: draftToSend.channel || 'auto',
          language: draftToSend.language || 'auto',
          audioFileName: draftToSend.audioFileName || '',
          confirmed: true,
        });
        setPendingPhoneDraft(null);
        pendingPhoneDraftRef.current = null;
        const statusMsg =
          draftToSend.language === 'bn'
            ? `মেসেজ ${draftToSend.recipientName}-এর ফোনে সফলভাবে পাঠানো হয়েছে (${res.log?.channel || draftToSend.channel})।`
            : `Message sent to ${draftToSend.recipientName} via ${res.log?.channel || draftToSend.channel}.`;
        setExchanges((prev) => [...prev, { role: 'assistant', content: statusMsg }]);
        showToast(statusMsg, 'success');
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(statusMsg);
        }
      } catch (err) {
        const errMsg = getErrorMessage(err, 'Failed to send phone message.');
        setExchanges((prev) => [...prev, { role: 'assistant', content: `মেসেজ পাঠানো যায়নি: ${errMsg}` }]);
        showToast(errMsg, 'error');
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(
            draftToSend.language === 'bn' ? `দুঃখিত, মেসেজ পাঠানো যায়নি। ${errMsg}` : `Sorry, failed to send: ${errMsg}`
          );
        }
      }
    },
    [showToast, user?.assistantSettings?.voiceEnabled, voice]
  );

  const recordInlineVoiceClip = useCallback(
    (baseDraft) =>
      new Promise(async (resolve) => {
        voice.stopListening();
        setRecordingPhoneClip(true);
        try {
          phoneRecorderRef.current = await startWavRecorder({
            autoStopOnSilence: true,
            onComplete: async (wavBlob) => {
              setRecordingPhoneClip(false);
              phoneRecorderRef.current = null;
              try {
                const upRes = await phoneMessagingService.uploadRecordedAudio(wavBlob, speechLang);
                resolve({
                  ...baseDraft,
                  mode: 'voice',
                  audioSource: 'recorded',
                  audioFileName: upRes.audioFileName,
                  audioUrl: upRes.audioUrl,
                  messageText: upRes.transcript || baseDraft.messageText || 'Recorded voice message',
                });
              } catch {
                resolve(null);
              }
            },
            onError: () => {
              setRecordingPhoneClip(false);
              phoneRecorderRef.current = null;
              resolve(null);
            },
          });
        } catch {
          setRecordingPhoneClip(false);
          resolve(null);
        }
      }),
    [speechLang, voice]
  );

  const handleVoiceTurn = async (text) => {
    const clean = text.trim();
    if (!clean || processing || processingRef.current) return;

    lastActivityAtRef.current = Date.now();
    processingRef.current = true;
    setProcessing(true);
    setExchanges((prev) => [...prev, { role: 'user', content: clean }]);

    try {
      // 1. Handle confirmation / cancellation of an active phone message draft
      if (pendingPhoneDraftRef.current && !awaitingPhoneTextBodyRef.current) {
        if (isConfirmationPhrase(clean)) {
          await dispatchPendingPhoneDraft(pendingPhoneDraftRef.current);
          return;
        }
        if (isCancellationPhrase(clean)) {
          const isBn = pendingPhoneDraftRef.current.language === 'bn';
          setPendingPhoneDraft(null);
          pendingPhoneDraftRef.current = null;
          const cancelReply = isBn ? 'ঠিক আছে, মেসেজ পাঠানো বাতিল করা হয়েছে।' : 'Okay, phone message cancelled.';
          setExchanges((prev) => [...prev, { role: 'assistant', content: cancelReply }]);
          if (user?.assistantSettings?.voiceEnabled !== false) {
            await voice.speak(cancelReply);
          }
          return;
        }
      }

      // 2. Handle second turn when waiting for text message body
      if (pendingPhoneDraftRef.current && awaitingPhoneTextBodyRef.current) {
        setAwaitingPhoneTextBody(false);
        awaitingPhoneTextBodyRef.current = false;
        const nextDraft = { ...pendingPhoneDraftRef.current, messageText: clean };
        setPendingPhoneDraft(nextDraft);
        pendingPhoneDraftRef.current = nextDraft;
        const confirmPrompt = buildConfirmationPrompt(nextDraft);
        setExchanges((prev) => [...prev, { role: 'assistant', content: confirmPrompt }]);
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(confirmPrompt);
        }
        return;
      }

      // 3. Detect new Voice-to-Phone Messaging command seamlessly inside Voice Console
      if (looksLikePhoneMessageCommand(clean)) {
        const parseRes = await phoneMessagingService.parseVoice({ transcript: clean, lang: speechLang });
        const p = parseRes.parsed || {};
        let nextDraft = {
          rawCommand: clean,
          contactId: p.matchedContactId || null,
          recipientName: p.recipientName || 'My Phone',
          messageText: p.messageText || '',
          mode: p.mode === 'voice' ? 'voice' : 'text',
          audioSource: p.mode === 'voice' ? 'tts' : 'none',
          channel: p.resolvedChannel || p.channel || 'auto',
          language: p.language || 'auto',
          audioFileName: '',
          audioUrl: '',
        };

        if (p.needsMessageContent && nextDraft.mode === 'voice') {
          const askRecord =
            nextDraft.language === 'bn'
              ? `ঠিক আছে! তোমার ${nextDraft.recipientName}-এর জন্য কী ভয়েস মেসেজ পাঠাতে চাও? এখন বলো, আমি রেকর্ড করছি।`
              : `Okay! Speak the voice message you want to record for ${nextDraft.recipientName}.`;
          setExchanges((prev) => [...prev, { role: 'assistant', content: askRecord }]);
          if (user?.assistantSettings?.voiceEnabled !== false) {
            await voice.speak(askRecord);
          }
          const recordedDraft = await recordInlineVoiceClip(nextDraft);
          if (!recordedDraft) {
            const failMsg = 'দুঃখিত, ভয়েস রেকর্ড করা যায়নি। আবার চেষ্টা করো।';
            setExchanges((prev) => [...prev, { role: 'assistant', content: failMsg }]);
            if (user?.assistantSettings?.voiceEnabled !== false) await voice.speak(failMsg);
            return;
          }
          nextDraft = recordedDraft;
        } else if (p.needsMessageContent && nextDraft.mode === 'text') {
          setPendingPhoneDraft(nextDraft);
          pendingPhoneDraftRef.current = nextDraft;
          setAwaitingPhoneTextBody(true);
          awaitingPhoneTextBodyRef.current = true;
          const askText =
            nextDraft.language === 'bn'
              ? `ঠিক আছে! তোমার ${nextDraft.recipientName}-কে কী মেসেজ পাঠাতে চাও বলো?`
              : `Sure! What text message should I send to ${nextDraft.recipientName}?`;
          setExchanges((prev) => [...prev, { role: 'assistant', content: askText }]);
          if (user?.assistantSettings?.voiceEnabled !== false) await voice.speak(askText);
          return;
        } else if (nextDraft.mode === 'voice' && nextDraft.messageText) {
          const ttsPrev = await phoneMessagingService.previewAudio({
            text: nextDraft.messageText,
            lang: nextDraft.language,
          });
          nextDraft.audioFileName = ttsPrev.audioFileName;
          nextDraft.audioUrl = ttsPrev.audioUrl;
        }

        setPendingPhoneDraft(nextDraft);
        pendingPhoneDraftRef.current = nextDraft;
        const confirmPrompt = buildConfirmationPrompt(nextDraft);
        setExchanges((prev) => [...prev, { role: 'assistant', content: confirmPrompt }]);
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(confirmPrompt);
        }
        return;
      }

      // 4. Default general Personal Assistant AI conversation
      const res = await aiService.chat({
        conversationId: conversationIdRef.current,
        message: clean,
      });
      setConversationId(res.conversationId);
      conversationIdRef.current = res.conversationId;
      const replyText = res.assistantMessage?.content || '';
      setExchanges((prev) => [...prev, { role: 'assistant', content: replyText }]);
      if (user?.assistantSettings?.voiceEnabled !== false && replyText) {
        await voice.speak(replyText);
      }
      refreshUser();
    } catch (err) {
      showToast(getErrorMessage(err, 'Voice assistant request failed.'), 'error');
    } finally {
      lastActivityAtRef.current = Date.now();
      processingRef.current = false;
      setProcessing(false);
      if (conversationActiveRef.current && continuousModeRef.current && !voice.isMuted) {
        scheduleAutoListen(350);
      }
    }
  };

  sendVoiceTurnRef.current = handleVoiceTurn;

  const handleIdleCheckIn = async () => {
    if (
      !conversationActiveRef.current ||
      !autoAskIdleRef.current ||
      processingRef.current ||
      voice.isMuted ||
      voice.isSpeaking ||
      voice.isTranscribing ||
      voice.interimTranscript
    ) {
      return;
    }

    processingRef.current = true;
    setProcessing(true);
    voice.stopListening();

    try {
      const res = await aiService.proactiveQuestion({
        conversationId: conversationIdRef.current,
        previousQuestions: askedQuestionsRef.current.slice(-10),
      });
      if (res.conversationId) {
        setConversationId(res.conversationId);
        conversationIdRef.current = res.conversationId;
      }
      const questionText = (res.question || '').trim();
      if (questionText) {
        askedQuestionsRef.current = [...askedQuestionsRef.current.slice(-15), questionText];
        setExchanges((prev) => [...prev, { role: 'assistant', content: questionText }]);
        if (user?.assistantSettings?.voiceEnabled !== false) {
          await voice.speak(questionText);
        }
      }
    } catch {
      // ignore transient idle check-in error to keep voice loop smooth
    } finally {
      lastActivityAtRef.current = Date.now();
      processingRef.current = false;
      setProcessing(false);
      if (conversationActiveRef.current && continuousModeRef.current && !voice.isMuted) {
        scheduleAutoListen(350);
      }
    }
  };

  handleIdleCheckInRef.current = handleIdleCheckIn;

  const runWelcomeSequence = useCallback(async () => {
    if (!user) return;
    const displayName = user.name || 'Jakaria';
    const welcomeText = `Hello ${displayName}! Welcome back. I am your personal assistant. I am ready to talk with you. How are you today?`;

    setConversationActive(true);
    conversationActiveRef.current = true;
    setExchanges((prev) => [...prev, { role: 'assistant', content: welcomeText }]);

    if (user?.assistantSettings?.voiceEnabled !== false) {
      await voice.speak(welcomeText);
    }

    lastActivityAtRef.current = Date.now();
    if (conversationActiveRef.current && continuousModeRef.current && !voice.isMuted) {
      scheduleAutoListen(350);
    }
  }, [user, voice, scheduleAutoListen]);

  // Reset silence timer whenever user starts speaking
  useEffect(() => {
    if (voice.interimTranscript || voice.audioLevel > 0.08) {
      lastActivityAtRef.current = Date.now();
    }
  }, [voice.interimTranscript, voice.audioLevel]);

  // Ask varied follow-up questions every 10 seconds when user remains silent
  useEffect(() => {
    if (
      !conversationActive ||
      !autoAskIdle ||
      voice.isMuted ||
      voice.isSpeaking ||
      voice.isTranscribing ||
      processing
    ) {
      return undefined;
    }

    lastActivityAtRef.current = Date.now();
    const interval = setInterval(() => {
      if (
        !conversationActiveRef.current ||
        !autoAskIdleRef.current ||
        processingRef.current ||
        voice.isMuted ||
        voice.isSpeaking ||
        voice.isTranscribing ||
        voice.interimTranscript
      ) {
        return;
      }
      if (Date.now() - lastActivityAtRef.current >= 10000) {
        lastActivityAtRef.current = Date.now();
        handleIdleCheckInRef.current?.();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [
    conversationActive,
    autoAskIdle,
    voice.isMuted,
    voice.isSpeaking,
    voice.isTranscribing,
    voice.interimTranscript,
    processing,
  ]);

  // Automatic Welcome on Windows Desktop launch (?autostart=1) or enabled autoWelcome
  useEffect(() => {
    if (!user || welcomeTriggeredRef.current) return;
    const autostart = searchParams.get('autostart') === '1';
    const autoWelcomeEnabled = user?.assistantSettings?.autoWelcome !== false;
    const alreadyWelcomed = sessionStorage.getItem(WELCOME_SESSION_KEY) === '1';

    if ((autostart || autoWelcomeEnabled) && !alreadyWelcomed) {
      welcomeTriggeredRef.current = true;
      sessionStorage.setItem(WELCOME_SESSION_KEY, '1');
      const timer = setTimeout(() => {
        runWelcomeSequence();
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [user, searchParams, runWelcomeSequence]);

  // Listen to Electron tray commands (Mute / Restart Voice)
  useEffect(() => {
    const desktop = typeof window !== 'undefined' ? window.nexusDesktop : null;
    if (!desktop) return;
    const unsubMute = desktop.onTrayToggleMute?.(() => {
      voice.toggleMute();
    });
    const unsubWelcome = desktop.onTrayRestartVoice?.(() => {
      runWelcomeSequence();
    });
    return () => {
      unsubMute?.();
      unsubWelcome?.();
    };
  }, [voice, runWelcomeSequence]);

  useEffect(() => {
    return () => {
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
      phoneRecorderRef.current?.cancel?.();
    };
  }, []);

  const handleStartConversation = () => {
    setConversationActive(true);
    conversationActiveRef.current = true;
    if (voice.isMuted) {
      voice.setMuted(false);
    }
    voice.startListening();
  };

  const handleStopConversation = () => {
    if (resumeTimeoutRef.current) {
      clearTimeout(resumeTimeoutRef.current);
    }
    setConversationActive(false);
    conversationActiveRef.current = false;
    voice.stopListening();
    voice.stopSpeaking();
  };

  const handleToggleMute = () => {
    if (voice.isMuted) {
      voice.setMuted(false);
      if (conversationActiveRef.current && !voice.isSpeaking && !processing) {
        scheduleAutoListen(150);
      }
    } else {
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
      voice.setMuted(true);
    }
  };

  const orbState = voice.isMuted
    ? 'muted'
    : voice.isListening || recordingPhoneClip
    ? 'listening'
    : processing || voice.isTranscribing
    ? 'thinking'
    : voice.isSpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            Personal Assistant Voice Console
            {conversationActive && !voice.isMuted && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 px-2.5 py-0.5 text-[11px] font-mono text-[#22C55E]">
                <Radio className="w-3 h-3 animate-pulse" />
                LIVE
              </span>
            )}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Hands-free Bangla & English two-way voice conversation with automatic echo protection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Languages className="w-4 h-4 text-[#00D9FF]" />
            <select
              aria-label="Speech recognition language"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="jarvis-input py-2 text-xs w-44"
            >
              <option value="bn-BD">বাংলা + English (bn-BD)</option>
              <option value="bn-IN">বাংলা (bn-IN)</option>
              <option value="en-US">English (en-US)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setUseVadMode((v) => !v)}
            title="Switch between Smart VAD (Whisper Bangla+English) and Browser SpeechRecognition"
            className={`jarvis-btn-secondary py-2 px-3 text-xs ${
              useVadMode ? 'border-[#00D9FF]/60 text-[#00D9FF]' : ''
            }`}
          >
            {useVadMode ? 'VAD + AI STT' : 'Browser STT'}
          </button>

          <button
            type="button"
            onClick={() => setContinuousMode((c) => !c)}
            className={`jarvis-btn-secondary py-2 px-3 text-xs ${
              continuousMode ? 'border-[#22C55E]/50 text-[#22C55E]' : ''
            }`}
          >
            {continuousMode ? 'Two-Way: ON' : 'Two-Way: OFF'}
          </button>

          <button
            type="button"
            onClick={() => setAutoAskIdle((a) => !a)}
            title="Automatically ask varied questions every 10 seconds if you stay silent"
            className={`jarvis-btn-secondary py-2 px-3 text-xs ${
              autoAskIdle ? 'border-[#00D9FF]/60 text-[#00D9FF]' : ''
            }`}
          >
            {autoAskIdle ? 'Auto-Ask (10s): ON' : 'Auto-Ask (10s): OFF'}
          </button>

          {voice.synthesisSupported && voice.voices.length > 0 && (
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#00D9FF]" />
              <select
                aria-label="Select speech voice"
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="jarvis-input py-2 text-xs max-w-[200px]"
              >
                <option value="">Auto (Bangla & English)</option>
                {voice.voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Voice Disabled Notice */}
      {user?.assistantSettings?.voiceEnabled === false && (
        <div className="jarvis-glass rounded-2xl p-4 border-amber-500/40 flex items-start gap-3 text-sm text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Voice Output is Disabled in Settings</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              Enable &ldquo;Text-to-Speech&rdquo; in Settings if you want your Personal Assistant to speak replies aloud.
            </p>
          </div>
        </div>
      )}

      {/* Browser Compatibility Notice */}
      {(!voice.recognitionSupported || !voice.browserSynthesisSupported) && (
        <div className="jarvis-glass rounded-2xl p-4 border-amber-500/40 flex items-start gap-3 text-sm text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Limited Browser Voice Support Detected</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              {!voice.recognitionSupported && 'Speech-to-text (SpeechRecognition) is unavailable in this browser. '}
              {!voice.browserSynthesisSupported &&
                'Native browser Text-to-speech is unavailable; Cloud Voice fallback will be used. '}
              You can still type prompts below or use the Desktop App / Chrome / Edge for full voice mode.
            </p>
          </div>
        </div>
      )}

      {/* Main Orb Stage */}
      <section className="jarvis-glass rounded-2xl p-6 sm:p-10 flex flex-col items-center text-center space-y-5">
        <JarvisOrb
          state={orbState}
          size="lg"
          voiceLevel={voice.audioLevel}
          voiceBands={voice.voiceBands}
          onClick={voice.isListening ? handleStopConversation : handleStartConversation}
        />

        <VoiceWaveform
          active={voice.isListening || voice.isSpeaking}
          mode={voice.isListening ? 'listening' : voice.isSpeaking ? 'speaking' : 'idle'}
          voiceLevel={voice.audioLevel}
          voiceBands={voice.voiceBands}
        />

        {voice.sttMode === 'vad' && voice.isListening && (
          <div className="w-48 h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#22C55E] transition-all duration-75"
              style={{ width: `${Math.round(Math.min(1, voice.audioLevel) * 100)}%` }}
            />
          </div>
        )}

        <div className="min-h-[28px] text-sm">
          {recordingPhoneClip ? (
            <p className="text-red-300 font-mono">Recording your voice message clip... speak now!</p>
          ) : voice.isMuted ? (
            <p className="text-amber-300 font-mono">Microphone Muted</p>
          ) : voice.isTranscribing ? (
            <p className="text-[#00D9FF] font-mono">Transcribing your voice...</p>
          ) : voice.isListening ? (
            <p className="text-[#22C55E] font-mono">
              {voice.interimTranscript ? `"${voice.interimTranscript}"` : 'Listening — speak naturally in Bangla or English...'}
            </p>
          ) : processing ? (
            <p className="text-purple-300 font-mono">Personal Assistant is thinking...</p>
          ) : voice.isSpeaking ? (
            <p className="text-[#00D9FF] font-mono">Speaking response (mic paused for echo guard)...</p>
          ) : (
            <p className="text-[#94A3B8]">
              Click <span className="text-[#00D9FF] font-medium">Start Listening</span> to begin hands-free conversation
            </p>
          )}
        </div>

        {voice.voiceError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2">
            {voice.voiceError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          {voice.isListening || conversationActive ? (
            <button type="button" onClick={handleStopConversation} className="jarvis-btn-danger">
              <MicOff className="w-4 h-4" />
              Stop Listening
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartConversation}
              disabled={!voice.recognitionSupported || processing}
              className="jarvis-btn-primary"
            >
              <Mic className="w-4 h-4" />
              Start Listening
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMute}
            className={`jarvis-btn-secondary ${
              voice.isMuted ? 'border-amber-400/60 text-amber-300' : ''
            }`}
          >
            {voice.isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#22C55E]" />}
            {voice.isMuted ? 'Unmute Mic' : 'Mute Mic'}
          </button>

          {voice.isSpeaking && (
            <button type="button" onClick={voice.stopSpeaking} className="jarvis-btn-secondary">
              <VolumeX className="w-4 h-4 text-amber-300" />
              Interrupt Speech
            </button>
          )}

          <button
            type="button"
            onClick={runWelcomeSequence}
            disabled={processing}
            className="jarvis-btn-secondary"
            title="Play welcome greeting and start listening"
          >
            <Sparkles className="w-4 h-4 text-[#00D9FF]" />
            Welcome & Listen
          </button>
        </div>

        {/* Text fallback inside Voice Console */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualText.trim()) return;
            const txt = manualText;
            setManualText('');
            handleVoiceTurn(txt);
          }}
          className="w-full max-w-xl flex items-center gap-2 pt-2"
        >
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder='Or type a voice command (e.g. "কেমন আছো?" or "Hello")'
            className="jarvis-input"
          />
          <button
            type="submit"
            disabled={!manualText.trim() || processing}
            className="jarvis-btn-secondary shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Inline Pending Phone Message Preview Card */}
      {pendingPhoneDraft && (
        <section className="jarvis-glass rounded-2xl p-4 border-2 border-[#00D9FF]/50 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Smartphone className="w-4 h-4 text-[#00D9FF]" />
              Phone Message Confirmation ({pendingPhoneDraft.recipientName} via {pendingPhoneDraft.channel})
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingPhoneDraft(null);
                setAwaitingPhoneTextBody(false);
              }}
              className="text-[#94A3B8] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-[#E2E8F0]">
            {pendingPhoneDraft.messageText || 'Waiting for your spoken message...'}
          </p>
          {pendingPhoneDraft.audioUrl && (
            <audio controls src={pendingPhoneDraft.audioUrl} className="h-9 w-full" />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPendingPhoneDraft(null);
                setAwaitingPhoneTextBody(false);
              }}
              className="jarvis-btn-secondary text-xs"
            >
              Cancel ("না / বাতিল")
            </button>
            <button
              type="button"
              disabled={processing || (!pendingPhoneDraft.messageText && !pendingPhoneDraft.audioFileName)}
              onClick={() => dispatchPendingPhoneDraft(pendingPhoneDraft)}
              className="jarvis-btn-primary text-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirm &amp; Send ("হ্যাঁ / পাঠাও")
            </button>
          </div>
        </section>
      )}

      {/* Voice Transcript History */}
      {exchanges.length > 0 && (
        <section className="jarvis-glass rounded-2xl p-5 space-y-4">
          <h2 className="font-display font-semibold text-white">Voice Session Transcript</h2>
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {exchanges.map((item, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3.5 text-sm ${
                  item.role === 'user'
                    ? 'bg-[#00D9FF]/10 border border-[#00D9FF]/25 ml-auto max-w-2xl'
                    : 'bg-[#0D1424]/85 border border-white/10 max-w-2xl'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-mono uppercase text-[#00D9FF]">
                    {item.role === 'user' ? user?.name : 'Personal Assistant'}
                  </span>
                  {item.role === 'assistant' && voice.synthesisSupported && (
                    <button
                      type="button"
                      onClick={() => voice.speak(item.content)}
                      className="text-xs text-[#94A3B8] hover:text-white flex items-center gap-1"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Replay
                    </button>
                  )}
                </div>
                <MarkdownRenderer content={item.content} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
