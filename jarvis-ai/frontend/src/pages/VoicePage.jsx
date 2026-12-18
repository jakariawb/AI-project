import { useState, useRef } from 'react';
import { Mic, MicOff, Volume2, VolumeX, AlertTriangle, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { aiService } from '../services/jarvisApi';
import { getErrorMessage } from '../services/api';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import JarvisOrb from '../components/JarvisOrb';
import VoiceWaveform from '../components/VoiceWaveform';
import MarkdownRenderer from '../components/MarkdownRenderer';

export default function VoicePage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [conversationId, setConversationId] = useState(null);
  const [exchanges, setExchanges] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState(user?.assistantSettings?.voiceName || '');
  const [manualText, setManualText] = useState('');

  const sendVoiceTurnRef = useRef(null);
  const processingRef = useRef(false);

  const voice = useVoiceAssistant({
    voiceName: selectedVoice,
    voiceRate: user?.assistantSettings?.voiceRate || 1,
    voicePitch: user?.assistantSettings?.voicePitch || 1,
    voiceEnabled: user?.assistantSettings?.voiceEnabled !== false,
    onFinalTranscript: (spokenText) => {
      sendVoiceTurnRef.current?.(spokenText);
    },
  });

  const handleVoiceTurn = async (text) => {
    const clean = text.trim();
    if (!clean || processing || processingRef.current) return;

    processingRef.current = true;
    setProcessing(true);
    setExchanges((prev) => [...prev, { role: 'user', content: clean }]);

    try {
      const res = await aiService.chat({
        conversationId,
        message: clean,
      });
      setConversationId(res.conversationId);
      const replyText = res.assistantMessage?.content || '';
      setExchanges((prev) => [...prev, { role: 'assistant', content: replyText }]);
      if (user?.assistantSettings?.voiceEnabled !== false) {
        voice.speak(replyText);
      }
      refreshUser();
    } catch (err) {
      showToast(getErrorMessage(err, 'Voice assistant request failed.'), 'error');
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  sendVoiceTurnRef.current = handleVoiceTurn;

  const orbState = voice.isListening
    ? 'listening'
    : processing
    ? 'thinking'
    : voice.isSpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Voice Assistant</h1>
          <p className="text-sm text-[#94A3B8]">
            Push-to-talk Web Speech recognition & natural SpeechSynthesis output. Microphone is only active while listening.
          </p>
        </div>

        {voice.synthesisSupported && voice.voices.length > 0 && (
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#00D9FF]" />
            <select
              aria-label="Select speech voice"
              value={selectedVoice}
              onChange={(e) => setSelectedVoice(e.target.value)}
              className="jarvis-input py-2 text-xs max-w-[240px]"
            >
              <option value="">Default System Voice</option>
              {voice.voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Browser Compatibility Notice */}
      {(!voice.recognitionSupported || !voice.synthesisSupported) && (
        <div className="jarvis-glass rounded-2xl p-4 border-amber-500/40 flex items-start gap-3 text-sm text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Limited Browser Voice Support Detected</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              {!voice.recognitionSupported && 'Speech-to-text (SpeechRecognition) is unavailable in this browser. '}
              {!voice.synthesisSupported && 'Text-to-speech (SpeechSynthesis) is unavailable in this browser. '}
              You can still type prompts below or use Chrome/Edge for full voice mode.
            </p>
          </div>
        </div>
      )}

      {/* Main Orb Stage */}
      <section className="jarvis-glass rounded-2xl p-6 sm:p-10 flex flex-col items-center text-center space-y-5">
        <JarvisOrb
          state={orbState}
          size="lg"
          onClick={voice.isListening ? voice.stopListening : voice.startListening}
        />

        <VoiceWaveform
          active={voice.isListening || voice.isSpeaking}
          mode={voice.isListening ? 'listening' : voice.isSpeaking ? 'speaking' : 'idle'}
        />

        <div className="min-h-[28px] text-sm">
          {voice.isListening && (
            <p className="text-[#22C55E] font-mono">
              {voice.interimTranscript ? `"${voice.interimTranscript}"` : 'Listening for your voice...'}
            </p>
          )}
          {processing && (
            <p className="text-purple-300 font-mono">JARVIS is processing your request...</p>
          )}
          {voice.isSpeaking && (
            <p className="text-[#00D9FF] font-mono">Speaking response...</p>
          )}
          {!voice.isListening && !processing && !voice.isSpeaking && (
            <p className="text-[#94A3B8]">
              Click <span className="text-[#00D9FF] font-medium">Start Listening</span> to speak with JARVIS
            </p>
          )}
        </div>

        {voice.voiceError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2">
            {voice.voiceError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          {voice.isListening ? (
            <button type="button" onClick={voice.stopListening} className="jarvis-btn-danger">
              <MicOff className="w-4 h-4" />
              Stop Listening
            </button>
          ) : (
            <button
              type="button"
              onClick={voice.startListening}
              disabled={!voice.recognitionSupported || processing}
              className="jarvis-btn-primary"
            >
              <Mic className="w-4 h-4" />
              Start Listening
            </button>
          )}

          {voice.isSpeaking && (
            <button type="button" onClick={voice.stopSpeaking} className="jarvis-btn-secondary">
              <VolumeX className="w-4 h-4 text-amber-300" />
              Interrupt Speech
            </button>
          )}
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
            placeholder='Or type a voice command (e.g. "Hello Jarvis")'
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
                    {item.role === 'user' ? user?.name : 'JARVIS'}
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
