import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BellRing,
  Smartphone,
  Volume2,
  CheckCircle2,
  AlarmClock,
  X,
  Wifi,
  WifiOff,
  MessageSquare,
} from 'lucide-react';
import { startAlarmLoop, stopAlarmLoop, playAlarmPreview } from '../utils/alarmSound';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export default function PhoneAlarmPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [activated, setActivated] = useState(false);
  const [connected, setConnected] = useState(false);
  const [userName, setUserName] = useState('');
  const [error, setError] = useState('');
  const [activeAlarm, setActiveAlarm] = useState(null);
  const [revealedMessages, setRevealedMessages] = useState([]);

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const wakeLockRef = useRef(null);
  const msgTimersRef = useRef([]);

  const clearMessageTimers = () => {
    msgTimersRef.current.forEach((t) => clearTimeout(t));
    msgTimersRef.current = [];
  };

  const stopAlarmPlayback = useCallback(() => {
    stopAlarmLoop();
    clearMessageTimers();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load?.();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakBanglaOnPhone = useCallback(async (text) => {
    if (!text) return;
    try {
      const res = await fetch(`${API_BASE_URL}/settings/phone-tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, text }),
      });
      if (!res.ok) throw new Error('Phone TTS failed');

      const blob = await res.blob();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(blob);
      audioUrlRef.current = objectUrl;

      const audio = audioRef.current || new Audio();
      audioRef.current = audio;
      audio.muted = false;
      audio.src = objectUrl;
      await audio.play();
    } catch {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = 'bn-BD';
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore fallback error
        }
      }
    }
  }, [token]);

  const triggerPhoneAlarm = useCallback(
    (payload) => {
      stopAlarmPlayback();
      setActiveAlarm(payload);
      setRevealedMessages([]);

      startAlarmLoop();
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([500, 200, 500, 200, 700]);
      }

      speakBanglaOnPhone(
        payload.voiceText ||
          'আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।'
      );

      // Deliver 2-3 sequential alert messages on the phone screen
      const msgs = Array.isArray(payload.messages) && payload.messages.length
        ? payload.messages
        : [
            `⏰ টাস্ক অ্যালার্ম: ${payload.title}`,
            '🗣️ আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।',
          ];

      msgs.forEach((msg, index) => {
        const timer = setTimeout(() => {
          setRevealedMessages((prev) => [...prev, msg]);
        }, index * 1200);
        msgTimersRef.current.push(timer);
      });

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`⏰ ${payload.title}`, {
            body: 'আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।',
          });
        } catch {
          // ignore
        }
      }
    },
    [stopAlarmPlayback, speakBanglaOnPhone]
  );

  const handleActivatePhone = async () => {
    setError('');
    if (!token) {
      setError('Invalid phone link. Please open the link generated from Laptop Settings.');
      return;
    }

    // Unlock audio playback on mobile Chrome/Safari via user tap
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    audioRef.current.muted = true;
    audioRef.current.src =
      'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    audioRef.current.play()?.then(() => {
      audioRef.current.pause();
      audioRef.current.muted = false;
    }).catch(() => {
      audioRef.current.muted = false;
    });

    playAlarmPreview();

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }

    if (typeof navigator !== 'undefined' && navigator.wakeLock?.request) {
      navigator.wakeLock.request('screen').then((lock) => {
        wakeLockRef.current = lock;
      }).catch(() => {});
    }

    setActivated(true);
  };

  useEffect(() => {
    if (!activated || !token) return undefined;

    const es = new EventSource(
      `${API_BASE_URL}/settings/phone-stream?token=${encodeURIComponent(token)}`
    );

    es.addEventListener('connected', (event) => {
      setConnected(true);
      setError('');
      try {
        const data = JSON.parse(event.data);
        if (data.userName) setUserName(data.userName);
      } catch {
        // ignore
      }
    });

    es.addEventListener('alarm', (event) => {
      try {
        const payload = JSON.parse(event.data);
        triggerPhoneAlarm(payload);
      } catch {
        // ignore malformed payload
      }
    });

    es.onerror = () => {
      setConnected(false);
    };

    return () => {
      es.close();
      setConnected(false);
    };
  }, [activated, token, triggerPhoneAlarm]);

  useEffect(() => {
    return () => {
      stopAlarmPlayback();
      wakeLockRef.current?.release?.().catch(() => {});
    };
  }, [stopAlarmPlayback]);

  const sendAlarmAction = async (action, minutes = 5) => {
    const current = activeAlarm;
    stopAlarmPlayback();
    setActiveAlarm(null);
    if (!current) return;

    try {
      await fetch(`${API_BASE_URL}/settings/phone-action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          itemType: current.itemType || 'task',
          id: current.id,
          action,
          minutes,
        }),
      });
    } catch {
      // ignore network error on dismiss
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] hud-grid-bg text-[#F8FAFC] flex items-center justify-center p-4">
      <div className="jarvis-glass w-full max-w-md rounded-3xl p-6 space-y-6 border-[#00D9FF]/30">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#00D9FF]/15 border border-[#00D9FF]/40 flex items-center justify-center text-[#00D9FF]">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                Phone Alarm Companion
              </h1>
              <p className="text-xs text-[#94A3B8]">
                {userName ? `Connected for ${userName}` : 'Personal Assistant Sync'}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-mono ${
              connected
                ? 'bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E]'
                : 'bg-white/5 border border-white/10 text-[#94A3B8]'
            }`}
          >
            {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {connected ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {!activated ? (
          <div className="space-y-4 text-center py-4">
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              ফোনে কোনো অ্যাপ ইনস্টল না করেই ল্যাপটপের টাস্ক অ্যালার্ম, বাংলা ভয়েস এবং মেসেজ পেতে নিচের বাটনে ট্যাপ করুন:
            </p>
            <button
              type="button"
              onClick={handleActivatePhone}
              className="jarvis-btn-primary w-full py-3.5 text-base"
            >
              <Volume2 className="w-5 h-5" />
              Activate Phone Alarm &amp; Bangla Voice
            </button>
          </div>
        ) : activeAlarm ? (
          <div className="space-y-4 rounded-2xl border-2 border-[#00D9FF]/60 bg-[#0D1424]/90 p-5 shadow-[0_0_40px_rgba(0,217,255,0.28)]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <BellRing className="w-7 h-7 text-[#00D9FF] animate-bounce shrink-0" />
                <div>
                  <p className="text-[11px] font-mono uppercase text-[#00D9FF]">
                    Task Alarm Ringing
                  </p>
                  <h2 className="font-display text-lg font-bold text-white">
                    {activeAlarm.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => sendAlarmAction('dismiss')}
                className="text-[#94A3B8] hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {revealedMessages.map((msg, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-xl bg-[#00D9FF]/10 border border-[#00D9FF]/25 px-3 py-2.5 text-xs text-white"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#00D9FF] shrink-0 mt-0.5" />
                  <span>{msg}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => sendAlarmAction('snooze', 5)}
                className="jarvis-btn-secondary text-xs py-2 px-3"
              >
                <AlarmClock className="w-4 h-4 text-amber-300" />
                Snooze 5m
              </button>
              {activeAlarm.itemType === 'task' && (
                <button
                  type="button"
                  onClick={() => sendAlarmAction('complete')}
                  className="jarvis-btn-secondary text-xs py-2 px-3 border-[#22C55E]/40 text-[#22C55E]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Complete
                </button>
              )}
              <button
                type="button"
                onClick={() => sendAlarmAction('dismiss')}
                className="jarvis-btn-primary text-xs py-2 px-4 ml-auto"
              >
                Stop Alarm
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#00D9FF]/20 bg-[#0D1424]/70 p-6 text-center space-y-2">
            <BellRing className="w-8 h-8 text-[#22C55E] mx-auto animate-pulse" />
            <p className="text-sm font-medium text-white">Phone Alarm &amp; Bangla Voice Ready</p>
            <p className="text-xs text-[#94A3B8]">
              ল্যাপটপে টাস্কের সময় হলেই এই ফোনে অ্যালার্ম বাজবে, মেসেজ আসবে এবং বাংলায় বলবে।
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
