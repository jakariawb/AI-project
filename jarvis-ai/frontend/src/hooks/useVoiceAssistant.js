import { useState, useEffect, useRef, useCallback } from 'react';
import { aiService } from '../services/jarvisApi';
import { computeRmsLevel, encodeWavBlob } from '../utils/audioVad';

const getSpeechRecognition = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

const BANGLA_CHAR_REGEX = /[\u0980-\u09FF]/;
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const VAD_SPEECH_THRESHOLD = 0.018;
const VAD_SILENCE_MS = 1150;
const VAD_MIN_SPEECH_MS = 320;
const VAD_MAX_UTTERANCE_MS = 25000;
const VAD_PREROLL_FRAMES = 8;
const VOICE_BAND_COUNT = 9;
const ZERO_BANDS = Array(VOICE_BAND_COUNT).fill(0);

const computeFrameBands = (samples, bandCount = VOICE_BAND_COUNT) => {
  if (!samples || samples.length === 0) return ZERO_BANDS;
  const step = Math.max(1, Math.floor(samples.length / bandCount));
  const bands = [];
  for (let b = 0; b < bandCount; b += 1) {
    let sumSq = 0;
    const start = b * step;
    const end = Math.min(samples.length, start + step);
    for (let i = start; i < end; i += 1) {
      sumSq += samples[i] * samples[i];
    }
    const rms = end > start ? Math.sqrt(sumSq / (end - start)) : 0;
    bands.push(Math.min(1, rms * 14));
  }
  return bands;
};

const cleanTextForSpeech = (text = '') => {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' Code block omitted for speech. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#>~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

const splitSpeechChunks = (text, maxLength = 170) => {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLength) return [trimmed];

  const chunks = [];
  let remaining = trimmed;

  while (remaining.length > maxLength) {
    const slice = remaining.slice(0, maxLength);
    let splitIdx = -1;

    for (const sep of ['।', '.', '!', '?', ';', ',', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx > Math.floor(maxLength * 0.35)) {
        splitIdx = idx + 1;
        break;
      }
    }

    if (splitIdx === -1) {
      const lastSpace = slice.lastIndexOf(' ');
      splitIdx = lastSpace > 0 ? lastSpace + 1 : maxLength;
    }

    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
};

export const useVoiceAssistant = ({
  voiceName = '',
  voiceRate = 1.0,
  voicePitch = 1.0,
  voiceEnabled = true,
  recognitionLang = 'bn-BD',
  continuousMode = false,
  isProcessing = false,
  preferServerVad = false,
  onFinalTranscript,
} = {}) => {
  const SpeechRecognitionClass = getSpeechRecognition();
  const isElectronDesktop = typeof window !== 'undefined' && Boolean(window.nexusDesktop?.isDesktop);
  const hasMediaRecorderSupport =
    typeof window !== 'undefined' && Boolean(navigator?.mediaDevices?.getUserMedia);

  // Electron does not include Google Web Speech API keys, so prefer local Web Audio VAD + backend Whisper STT
  const useVadStt = Boolean((preferServerVad || isElectronDesktop || !SpeechRecognitionClass) && hasMediaRecorderSupport);
  const recognitionSupported = Boolean(SpeechRecognitionClass || hasMediaRecorderSupport);
  const browserSynthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const synthesisSupported = typeof window !== 'undefined';

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceBands, setVoiceBands] = useState(ZERO_BANDS);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const onFinalRef = useRef(onFinalTranscript);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const sttAbortRef = useRef(null);
  const speechSessionRef = useRef(0);
  const speechResolveRef = useRef(null);
  const watchdogRef = useRef(null);
  const resumeTimerRef = useRef(null);
  const ttsAudioCtxRef = useRef(null);
  const ttsAnalyserRef = useRef(null);
  const ttsMediaSourceRef = useRef(null);
  const ttsMeterTimerRef = useRef(null);
  const synthPulseRef = useRef(0);

  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const isMutedRef = useRef(false);
  const isProcessingRef = useRef(isProcessing);
  const continuousModeRef = useRef(continuousMode);
  const recognitionLangRef = useRef(recognitionLang);

  // Browser SpeechRecognition refs
  const intentionalStopRef = useRef(false);
  const dispatchedFinalRef = useRef(false);
  const latestInterimRef = useRef('');
  const hadRecognitionErrorRef = useRef(false);

  // Web Audio VAD refs
  const vadStreamRef = useRef(null);
  const vadContextRef = useRef(null);
  const vadProcessorRef = useRef(null);
  const vadGateOpenRef = useRef(false);
  const vadSpeakingRef = useRef(false);
  const vadSpeechStartRef = useRef(0);
  const vadLastVoiceRef = useRef(0);
  const vadPreRollRef = useRef([]);
  const vadRecordingChunksRef = useRef([]);
  const vadSampleRateRef = useRef(48000);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
    if (isProcessing) {
      vadGateOpenRef.current = false;
    }
  }, [isProcessing]);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    recognitionLangRef.current = recognitionLang;
  }, [recognitionLang]);

  useEffect(() => {
    if (!browserSynthesisSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [browserSynthesisSupported]);

  const stopVoiceMeter = useCallback(() => {
    if (ttsMeterTimerRef.current) {
      clearInterval(ttsMeterTimerRef.current);
      ttsMeterTimerRef.current = null;
    }
    synthPulseRef.current = 0;
    setAudioLevel(0);
    setVoiceBands(ZERO_BANDS);
  }, []);

  const ensureTtsAnalyser = useCallback((audioEl) => {
    if (typeof window === 'undefined' || !audioEl) return null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ttsAudioCtxRef.current) {
        ttsAudioCtxRef.current = new AudioCtx();
      }
      if (ttsAudioCtxRef.current.state === 'suspended') {
        ttsAudioCtxRef.current.resume().catch(() => {});
      }
      if (!ttsMediaSourceRef.current) {
        const source = ttsAudioCtxRef.current.createMediaElementSource(audioEl);
        const analyser = ttsAudioCtxRef.current.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyser.connect(ttsAudioCtxRef.current.destination);
        ttsMediaSourceRef.current = source;
        ttsAnalyserRef.current = analyser;
      }
      return ttsAnalyserRef.current;
    } catch {
      return null;
    }
  }, []);

  const startTtsAnalyserMeter = useCallback(
    (audioEl, sessionId) => {
      stopVoiceMeter();
      const analyser = ensureTtsAnalyser(audioEl);
      if (!analyser) return;

      const bins = new Uint8Array(analyser.frequencyBinCount);
      ttsMeterTimerRef.current = setInterval(() => {
        if (speechSessionRef.current !== sessionId || !isSpeakingRef.current) {
          stopVoiceMeter();
          return;
        }
        analyser.getByteFrequencyData(bins);
        const usable = bins.slice(1, Math.min(bins.length, 19));
        let sum = 0;
        for (let i = 0; i < usable.length; i += 1) {
          sum += usable[i];
        }
        const avg = usable.length ? sum / (usable.length * 255) : 0;
        const level = Math.min(1, avg * 2.1);

        const bands = [];
        for (let b = 0; b < VOICE_BAND_COUNT; b += 1) {
          const idx = Math.min(usable.length - 1, Math.floor((b * usable.length) / VOICE_BAND_COUNT));
          bands.push(Math.min(1, (usable[idx] / 255) * 1.65));
        }

        setAudioLevel(level);
        setVoiceBands(bands);
      }, 55);
    },
    [ensureTtsAnalyser, stopVoiceMeter]
  );

  const startSynthPulseMeter = useCallback(
    (sessionId) => {
      stopVoiceMeter();
      synthPulseRef.current = 0.55;
      ttsMeterTimerRef.current = setInterval(() => {
        if (speechSessionRef.current !== sessionId || !isSpeakingRef.current) {
          stopVoiceMeter();
          return;
        }
        synthPulseRef.current = Math.max(0.12, synthPulseRef.current * 0.8);
        const base = synthPulseRef.current;
        const bands = Array.from({ length: VOICE_BAND_COUNT }, (_, idx) => {
          const centerWeight = 1 - Math.abs(idx - (VOICE_BAND_COUNT - 1) / 2) * 0.12;
          return Math.min(1, Math.max(0.08, base * centerWeight * (0.75 + Math.random() * 0.5)));
        });
        setAudioLevel(base);
        setVoiceBands(bands);
      }, 65);
    },
    [stopVoiceMeter]
  );

  const setSpeakingState = useCallback((val) => {
    isSpeakingRef.current = val;
    setIsSpeaking(val);
    if (val) {
      vadGateOpenRef.current = false;
    } else {
      stopVoiceMeter();
    }
  }, [stopVoiceMeter]);

  const resolvePendingSpeech = useCallback(() => {
    if (speechResolveRef.current) {
      const resolve = speechResolveRef.current;
      speechResolveRef.current = null;
      resolve();
    }
  }, []);

  const cleanupAudioElement = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onplay = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load?.();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const releaseVadPipeline = useCallback(() => {
    vadGateOpenRef.current = false;
    vadSpeakingRef.current = false;
    vadPreRollRef.current = [];
    vadRecordingChunksRef.current = [];
    setAudioLevel(0);
    setVoiceBands(ZERO_BANDS);

    if (vadProcessorRef.current) {
      try {
        vadProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      vadProcessorRef.current.onaudioprocess = null;
      vadProcessorRef.current = null;
    }

    if (vadContextRef.current) {
      try {
        vadContextRef.current.close();
      } catch {
        // ignore
      }
      vadContextRef.current = null;
    }

    if (vadStreamRef.current) {
      vadStreamRef.current.getTracks().forEach((track) => track.stop());
      vadStreamRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    speechSessionRef.current += 1;
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (browserSynthesisSupported) {
      window.speechSynthesis.cancel();
    }
    cleanupAudioElement();
    setSpeakingState(false);
    resolvePendingSpeech();
  }, [browserSynthesisSupported, cleanupAudioElement, resolvePendingSpeech, setSpeakingState]);

  const stopListening = useCallback(() => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    intentionalStopRef.current = true;
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore if already stopped
      }
    }

    if (sttAbortRef.current) {
      sttAbortRef.current.abort();
      sttAbortRef.current = null;
    }
    setIsTranscribing(false);
    releaseVadPipeline();
  }, [releaseVadPipeline]);

  const pauseListeningForSpeech = useCallback(() => {
    vadGateOpenRef.current = false;
    vadSpeakingRef.current = false;
    vadRecordingChunksRef.current = [];
    vadPreRollRef.current = [];
    setAudioLevel(0);

    if (!useVadStt && recognitionRef.current && isListeningRef.current) {
      intentionalStopRef.current = true;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [useVadStt]);

  const startVadListening = useCallback(async () => {
    if (isMutedRef.current || isSpeakingRef.current || isProcessingRef.current) return;

    // If VAD pipeline is already open, simply re-enable the gate cleanly
    if (vadStreamRef.current && vadContextRef.current) {
      if (vadContextRef.current.state === 'suspended') {
        await vadContextRef.current.resume().catch(() => {});
      }
      vadSpeakingRef.current = false;
      vadRecordingChunksRef.current = [];
      vadPreRollRef.current = [];
      vadGateOpenRef.current = true;
      isListeningRef.current = true;
      setIsListening(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });

      if (isMutedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      vadSampleRateRef.current = audioCtx.sampleRate || 48000;

      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      vadStreamRef.current = stream;
      vadContextRef.current = audioCtx;
      vadProcessorRef.current = processor;

      const flushUtteranceToWhisper = async (chunks) => {
        if (!chunks.length || isMutedRef.current) return;
        vadGateOpenRef.current = false;
        isListeningRef.current = false;
        setIsListening(false);
        setAudioLevel(0);
        setIsTranscribing(true);

        const controller = new AbortController();
        sttAbortRef.current = controller;

        try {
          const wavBlob = encodeWavBlob(chunks, vadSampleRateRef.current, 16000);
          const langHint =
            recognitionLangRef.current === 'en-US'
              ? 'en'
              : 'auto';
          const res = await aiService.stt(wavBlob, langHint, controller.signal);
          const text = String(res?.text || '').trim();
          if (text) {
            setTranscript(text);
            setVoiceError('');
            await onFinalRef.current?.(text);
          } else if (continuousModeRef.current && !isMutedRef.current && !isSpeakingRef.current) {
            vadGateOpenRef.current = true;
            isListeningRef.current = true;
            setIsListening(true);
          }
        } catch (err) {
          if (err?.name !== 'AbortError' && err?.name !== 'CanceledError') {
            setVoiceError(
              err?.response?.data?.message || err?.message || 'Speech transcription failed.'
            );
          }
        } finally {
          if (sttAbortRef.current === controller) {
            sttAbortRef.current = null;
          }
          setIsTranscribing(false);
        }
      };

      processor.onaudioprocess = (event) => {
        if (
          !vadGateOpenRef.current ||
          isMutedRef.current ||
          isSpeakingRef.current ||
          isProcessingRef.current
        ) {
          return;
        }

        const inputData = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(inputData);
        const rms = computeRmsLevel(copy);
        setAudioLevel(Math.min(1, rms * 14));
        setVoiceBands(computeFrameBands(copy));

        const now = Date.now();

        if (!vadSpeakingRef.current) {
          vadPreRollRef.current.push(copy);
          if (vadPreRollRef.current.length > VAD_PREROLL_FRAMES) {
            vadPreRollRef.current.shift();
          }

          if (rms >= VAD_SPEECH_THRESHOLD) {
            vadSpeakingRef.current = true;
            vadSpeechStartRef.current = now;
            vadLastVoiceRef.current = now;
            vadRecordingChunksRef.current = [...vadPreRollRef.current];
            vadPreRollRef.current = [];
            setInterimTranscript('Listening... speech detected');
          }
        } else {
          vadRecordingChunksRef.current.push(copy);
          if (rms >= VAD_SPEECH_THRESHOLD * 0.85) {
            vadLastVoiceRef.current = now;
          }

          const silenceElapsed = now - vadLastVoiceRef.current;
          const totalDuration = now - vadSpeechStartRef.current;

          if (silenceElapsed >= VAD_SILENCE_MS || totalDuration >= VAD_MAX_UTTERANCE_MS) {
            vadSpeakingRef.current = false;
            setInterimTranscript('');
            const capturedChunks = vadRecordingChunksRef.current;
            vadRecordingChunksRef.current = [];

            if (totalDuration >= VAD_MIN_SPEECH_MS) {
              flushUtteranceToWhisper(capturedChunks);
            }
          }
        }
      };

      vadGateOpenRef.current = !isSpeakingRef.current && !isProcessingRef.current;
      isListeningRef.current = true;
      setIsListening(true);
      setVoiceError('');
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setVoiceError(
        denied
          ? 'Microphone permission was denied. Please allow microphone access.'
          : err?.message || 'Unable to access microphone.'
      );
      releaseVadPipeline();
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [releaseVadPipeline]);

  const startBrowserListening = useCallback(() => {
    if (!SpeechRecognitionClass || isMutedRef.current || isSpeakingRef.current || isProcessingRef.current) {
      return;
    }

    intentionalStopRef.current = false;
    dispatchedFinalRef.current = false;
    latestInterimRef.current = '';
    hadRecognitionErrorRef.current = false;

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = recognitionLangRef.current || 'bn-BD';

      recognition.onstart = () => {
        isListeningRef.current = true;
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';

        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }

        const combinedInterim = interimText.trim();
        latestInterimRef.current = `${finalText} ${interimText}`.trim();
        setInterimTranscript(combinedInterim || finalText.trim());

        if (finalText.trim() && !dispatchedFinalRef.current) {
          const cleaned = finalText.trim();
          dispatchedFinalRef.current = true;
          setTranscript(cleaned);
          setInterimTranscript('');
          onFinalRef.current?.(cleaned);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'aborted' && intentionalStopRef.current) {
          isListeningRef.current = false;
          setIsListening(false);
          return;
        }
        hadRecognitionErrorRef.current = true;
        isListeningRef.current = false;
        setIsListening(false);

        // In continuous mode, silent timeout should quietly restart listening rather than breaking flow
        if (event.error === 'no-speech' && continuousModeRef.current && !isMutedRef.current) {
          return;
        }

        const errorMessages = {
          'not-allowed': 'Microphone permission was denied. Please allow microphone access in your browser.',
          'no-speech': 'No speech was detected. Click Start Listening and try speaking clearly.',
          'audio-capture': 'No microphone was found on your device.',
          network: 'Speech recognition encountered a network error.',
          'language-not-supported': `Speech recognition language (${recognitionLangRef.current || 'bn-BD'}) is not supported in this browser. Try Chrome or Edge.`,
        };
        setVoiceError(errorMessages[event.error] || `Voice recognition error: ${event.error}`);
      };

      recognition.onend = () => {
        isListeningRef.current = false;
        setIsListening(false);

        const fallbackText = latestInterimRef.current.trim();
        if (!dispatchedFinalRef.current && !hadRecognitionErrorRef.current && fallbackText) {
          dispatchedFinalRef.current = true;
          setTranscript(fallbackText);
          setInterimTranscript('');
          onFinalRef.current?.(fallbackText);
          return;
        }

        if (
          continuousModeRef.current &&
          !intentionalStopRef.current &&
          !isMutedRef.current &&
          !isSpeakingRef.current &&
          !isProcessingRef.current &&
          !dispatchedFinalRef.current
        ) {
          resumeTimerRef.current = setTimeout(() => {
            if (
              continuousModeRef.current &&
              !isMutedRef.current &&
              !isSpeakingRef.current &&
              !isProcessingRef.current
            ) {
              startBrowserListening();
            }
          }, 250);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setVoiceError(err.message || 'Unable to start microphone.');
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [SpeechRecognitionClass]);

  const startListening = useCallback(() => {
    setVoiceError('');
    if (isMutedRef.current) {
      setVoiceError('Microphone is muted. Unmute to start listening.');
      return;
    }
    if (!recognitionSupported) {
      setVoiceError(
        'Speech recognition is not supported in this browser. Try Chrome, Edge, or the Desktop app.'
      );
      return;
    }

    stopSpeaking();

    // Unlock HTMLAudioElement during user click so async AI replies autoplay cleanly
    if (typeof Audio !== 'undefined') {
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const unlockAudio = audioRef.current;
      unlockAudio.muted = true;
      unlockAudio.src = SILENT_WAV_DATA_URI;
      unlockAudio
        .play()
        ?.then(() => {
          unlockAudio.pause();
          unlockAudio.muted = false;
        })
        .catch(() => {
          unlockAudio.muted = false;
        });
    }

    if (useVadStt) {
      startVadListening();
    } else {
      startBrowserListening();
    }
  }, [recognitionSupported, stopSpeaking, useVadStt, startVadListening, startBrowserListening]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        stopListening();
      }
      return next;
    });
  }, [stopListening]);

  const setMuted = useCallback(
    (muted) => {
      const next = Boolean(muted);
      isMutedRef.current = next;
      setIsMuted(next);
      if (next) {
        stopListening();
      }
    },
    [stopListening]
  );

  const speakViaBackend = useCallback(
    async (cleanText, sessionId, lang = 'auto') => {
      if (speechSessionRef.current !== sessionId) {
        resolvePendingSpeech();
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setSpeakingState(true);

      try {
        const blob = await aiService.tts({ text: cleanText, lang }, controller.signal);
        if (speechSessionRef.current !== sessionId) {
          resolvePendingSpeech();
          return;
        }

        cleanupAudioElement();
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;

        const audio = audioRef.current || new Audio();
        audioRef.current = audio;
        audio.muted = false;
        audio.src = objectUrl;
        audio.playbackRate = Math.min(2, Math.max(0.5, Number(voiceRate) || 1));

        audio.onplay = () => {
          if (speechSessionRef.current === sessionId) {
            setSpeakingState(true);
            setVoiceError('');
            startTtsAnalyserMeter(audio, sessionId);
          }
        };
        audio.onended = () => {
          if (speechSessionRef.current === sessionId) {
            setSpeakingState(false);
            cleanupAudioElement();
            resolvePendingSpeech();
          }
        };
        audio.onerror = () => {
          if (speechSessionRef.current === sessionId) {
            setSpeakingState(false);
            cleanupAudioElement();
            setVoiceError('Unable to play voice audio in this browser.');
            resolvePendingSpeech();
          }
        };

        await audio.play();
      } catch (err) {
        if (err?.name === 'AbortError' || err?.name === 'CanceledError') {
          resolvePendingSpeech();
          return;
        }
        if (speechSessionRef.current !== sessionId) {
          resolvePendingSpeech();
          return;
        }

        setSpeakingState(false);
        cleanupAudioElement();

        if (err?.name === 'NotAllowedError') {
          setVoiceError('Browser blocked automatic audio playback. Click Replay or Start Conversation.');
          resolvePendingSpeech();
          return;
        }

        let errMessage = 'Could not generate Bangla/English speech audio.';
        if (err?.response?.data instanceof Blob) {
          try {
            const text = await err.response.data.text();
            const parsed = JSON.parse(text);
            if (parsed?.message) errMessage = parsed.message;
          } catch {
            // keep fallback message
          }
        } else if (err?.response?.data?.message) {
          errMessage = err.response.data.message;
        } else if (err?.message) {
          errMessage = err.message;
        }
        setVoiceError(errMessage);
        resolvePendingSpeech();
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
    },
    [cleanupAudioElement, resolvePendingSpeech, setSpeakingState, voiceRate]
  );

  const speak = useCallback(
    (text) => {
      if (!voiceEnabled || !text) return Promise.resolve();

      const cleanText = cleanTextForSpeech(text);
      if (!cleanText) return Promise.resolve();

      stopSpeaking();
      pauseListeningForSpeech();
      setVoiceError('');
      const sessionId = speechSessionRef.current;

      return new Promise((resolve) => {
        speechResolveRef.current = resolve;

        const hasBangla = BANGLA_CHAR_REGEX.test(cleanText);
        const liveVoices = browserSynthesisSupported
          ? window.speechSynthesis.getVoices() || voices
          : [];

        let targetVoice = null;
        if (hasBangla) {
          const chosen = voiceName ? liveVoices.find((v) => v.name === voiceName) : null;
          if (chosen && chosen.lang.toLowerCase().startsWith('bn')) {
            targetVoice = chosen;
          } else {
            targetVoice = liveVoices.find((v) => v.lang.toLowerCase().startsWith('bn')) || null;
          }
        } else if (voiceName) {
          targetVoice = liveVoices.find((v) => v.name === voiceName) || null;
        }

        // Use backend audio synthesis whenever Bangla has no local browser voice or inside desktop wrapper
        if (!browserSynthesisSupported || (hasBangla && !targetVoice)) {
          speakViaBackend(cleanText, sessionId, hasBangla ? 'auto' : 'en');
          return;
        }

        const chunks = splitSpeechChunks(cleanText, 170);
        if (chunks.length === 0) {
          resolvePendingSpeech();
          return;
        }

        let chunkIndex = 0;
        let startedAnyChunk = false;
        let fellBackToBackend = false;

        const triggerBackendFallback = () => {
          if (fellBackToBackend || speechSessionRef.current !== sessionId) return;
          fellBackToBackend = true;
          if (watchdogRef.current) {
            clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          window.speechSynthesis.cancel();
          speakViaBackend(cleanText, sessionId, hasBangla ? 'auto' : 'en');
        };

        const speakNextChunk = () => {
          if (fellBackToBackend || speechSessionRef.current !== sessionId) return;
          if (chunkIndex >= chunks.length) {
            setSpeakingState(false);
            resolvePendingSpeech();
            return;
          }

          const chunkText = chunks[chunkIndex];
          const chunkHasBangla = BANGLA_CHAR_REGEX.test(chunkText);
          const utterance = new SpeechSynthesisUtterance(chunkText);
          utterance.lang = chunkHasBangla ? 'bn-BD' : 'en-US';
          utterance.rate = voiceRate;
          utterance.pitch = voicePitch;

          if (chunkHasBangla && targetVoice) {
            utterance.voice = targetVoice;
          } else if (!chunkHasBangla && voiceName) {
            const enVoice = liveVoices.find((v) => v.name === voiceName);
            if (enVoice && !enVoice.lang.toLowerCase().startsWith('bn')) {
              utterance.voice = enVoice;
            }
          }

          utterance.onstart = () => {
            if (speechSessionRef.current !== sessionId) return;
            startedAnyChunk = true;
            if (watchdogRef.current) {
              clearTimeout(watchdogRef.current);
              watchdogRef.current = null;
            }
            setSpeakingState(true);
            startSynthPulseMeter(sessionId);
          };

          utterance.onboundary = () => {
            if (speechSessionRef.current === sessionId) {
              synthPulseRef.current = 0.72 + Math.random() * 0.28;
            }
          };

          utterance.onend = () => {
            if (fellBackToBackend || speechSessionRef.current !== sessionId) return;
            chunkIndex += 1;
            speakNextChunk();
          };

          utterance.onerror = (event) => {
            if (speechSessionRef.current !== sessionId) return;
            if (event?.error === 'canceled' || event?.error === 'interrupted') return;
            triggerBackendFallback();
          };

          if (!startedAnyChunk) {
            watchdogRef.current = setTimeout(() => {
              if (!startedAnyChunk && speechSessionRef.current === sessionId) {
                triggerBackendFallback();
              }
            }, 1800);
          }

          window.speechSynthesis.speak(utterance);
        };

        setTimeout(() => {
          if (speechSessionRef.current === sessionId) {
            speakNextChunk();
          }
        }, 40);
      });
    },
    [
      voiceEnabled,
      stopSpeaking,
      pauseListeningForSpeech,
      browserSynthesisSupported,
      voices,
      voiceName,
      voiceRate,
      voicePitch,
      speakViaBackend,
      resolvePendingSpeech,
      setSpeakingState,
    ]
  );

  useEffect(() => {
    return () => {
      intentionalStopRef.current = true;
      speechSessionRef.current += 1;
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      if (ttsAbortRef.current) ttsAbortRef.current.abort();
      if (sttAbortRef.current) sttAbortRef.current.abort();
      stopVoiceMeter();
      if (ttsAudioCtxRef.current) {
        ttsAudioCtxRef.current.close().catch(() => {});
        ttsAudioCtxRef.current = null;
      }
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (browserSynthesisSupported) {
        window.speechSynthesis.cancel();
      }
      releaseVadPipeline();
      cleanupAudioElement();
      resolvePendingSpeech();
    };
  }, [browserSynthesisSupported, cleanupAudioElement, releaseVadPipeline, resolvePendingSpeech]);

  const hasBanglaBrowserVoice = voices.some((v) => v.lang.toLowerCase().startsWith('bn'));

  return {
    recognitionSupported,
    synthesisSupported,
    browserSynthesisSupported,
    hasBanglaBrowserVoice,
    sttMode: useVadStt ? 'vad' : 'browser',
    isListening,
    isSpeaking,
    isTranscribing,
    isMuted,
    audioLevel,
    voiceBands,
    transcript,
    interimTranscript,
    voices,
    voiceError,
    setVoiceError,
    startListening,
    stopListening,
    toggleMute,
    setMuted,
    speak,
    stopSpeaking,
  };
};
