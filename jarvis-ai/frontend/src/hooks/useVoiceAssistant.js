import { useState, useEffect, useRef, useCallback } from 'react';

const getSpeechRecognition = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

export const useVoiceAssistant = ({
  voiceName = '',
  voiceRate = 1.0,
  voicePitch = 1.0,
  voiceEnabled = true,
  onFinalTranscript,
} = {}) => {
  const SpeechRecognitionClass = getSpeechRecognition();
  const recognitionSupported = Boolean(SpeechRecognitionClass);
  const synthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    if (!synthesisSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [synthesisSupported]);

  const stopSpeaking = useCallback(() => {
    if (!synthesisSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [synthesisSupported]);

  const speak = useCallback(
    (text) => {
      if (!synthesisSupported || !voiceEnabled || !text) return;

      // Strip markdown code markers/URLs for natural speech
      const cleanText = String(text)
        .replace(/```[\s\S]*?```/g, ' Code block omitted for speech. ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_#>]/g, '')
        .trim();

      if (!cleanText) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = voiceRate;
      utterance.pitch = voicePitch;

      if (voiceName) {
        const chosen = voices.find((v) => v.name === voiceName);
        if (chosen) utterance.voice = chosen;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [synthesisSupported, voiceEnabled, voiceRate, voicePitch, voiceName, voices]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore if already stopped
      }
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    setVoiceError('');
    if (!recognitionSupported) {
      setVoiceError(
        'Speech recognition is not supported in this browser. Try Chrome, Edge, or Safari, or type your message.'
      );
      return;
    }

    stopSpeaking();

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }

        setInterimTranscript(interimText);
        if (finalText.trim()) {
          const cleaned = finalText.trim();
          setTranscript(cleaned);
          setInterimTranscript('');
          onFinalRef.current?.(cleaned);
        }
      };

      recognition.onerror = (event) => {
        const errorMessages = {
          'not-allowed': 'Microphone permission was denied. Please allow microphone access in your browser.',
          'no-speech': 'No speech was detected. Click Start Listening and try speaking clearly.',
          'audio-capture': 'No microphone was found on your device.',
          network: 'Speech recognition encountered a network error.',
        };
        setVoiceError(errorMessages[event.error] || `Voice recognition error: ${event.error}`);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setVoiceError(err.message || 'Unable to start microphone.');
      setIsListening(false);
    }
  }, [recognitionSupported, SpeechRecognitionClass, stopSpeaking]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (synthesisSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [synthesisSupported]);

  return {
    recognitionSupported,
    synthesisSupported,
    isListening,
    isSpeaking,
    transcript,
    interimTranscript,
    voices,
    voiceError,
    setVoiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
};
