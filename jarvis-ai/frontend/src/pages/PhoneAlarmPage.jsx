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
  Mic,
  MicOff,
  Battery,
  Send,
} from 'lucide-react';
import { startAlarmLoop, stopAlarmLoop, playAlarmPreview } from '../utils/alarmSound';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const PHONE_TOKEN_STORAGE_KEY = 'assistant_phone_token';

const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

const detectDeviceName = () => {
  if (typeof navigator === 'undefined') return 'Phone Browser';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Phone';
  if (/iPhone|iPad/i.test(ua)) return 'iPhone / iPad';
  if (/Windows/i.test(ua)) return 'Windows Browser';
  return 'Mobile Browser';
};

export default function PhoneAlarmPage() {
  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get('token') || '';
  const [token] = useState(() => {
    if (queryToken) {
      try {
        localStorage.setItem(PHONE_TOKEN_STORAGE_KEY, queryToken);
      } catch {
        // ignore storage errors
      }
      return queryToken;
    }
    try {
      return localStorage.getItem(PHONE_TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [activated, setActivated] = useState(false);
  const [connected, setConnected] = useState(false);
  const [userName, setUserName] = useState('');
  const [error, setError] = useState('');
  const [activeAlarm, setActiveAlarm] = useState(null);
  const [revealedMessages, setRevealedMessages] = useState([]);
  const [pushStatus, setPushStatus] = useState('checking'); // 'active' | 'insecure-http' | 'unsupported' | 'denied' | 'checking'

  // Live phone status & permissions
  const [batteryInfo, setBatteryInfo] = useState({ level: null, charging: null });
  const [micReady, setMicReady] = useState(false);
  const [notifReady, setNotifReady] = useState(
    typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );

  // Assistant chat & voice on phone
  const [conversationId, setConversationId] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [chatExchanges, setChatExchanges] = useState([]);
  const [sendingChat, setSendingChat] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [phoneVolume, setPhoneVolume] = useState(100);
  const [remoteLinkCard, setRemoteLinkCard] = useState('');

  const clientIdRef = useRef(`phone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const wakeLockRef = useRef(null);
  const torchStreamRef = useRef(null);
  const volumeRef = useRef(100);
  const msgTimersRef = useRef([]);
  const recognitionRef = useRef(null);
  const togglePhoneMicRef = useRef(null);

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

  const speakBanglaOnPhone = useCallback(
    async (text) => {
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
        audio.volume = Math.min(1, Math.max(0, volumeRef.current / 100));
        audio.src = objectUrl;
        await audio.play();
      } catch {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            const utter = new SpeechSynthesisUtterance(text);
            utter.lang = 'bn-BD';
            utter.volume = Math.min(1, Math.max(0, volumeRef.current / 100));
            window.speechSynthesis.speak(utter);
          } catch {
            // ignore fallback error
          }
        }
      }
    },
    [token]
  );

  const reportPhoneStatus = useCallback(
    async (overrides = {}) => {
      if (!token) return;
      try {
        await fetch(`${API_BASE_URL}/settings/phone-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token,
            clientId: clientIdRef.current,
            deviceName: detectDeviceName(),
            battery: overrides.battery ?? batteryInfo.level,
            charging: overrides.charging ?? batteryInfo.charging,
            micReady: overrides.micReady ?? micReady,
            notifReady: overrides.notifReady ?? notifReady,
            volume: overrides.volume ?? volumeRef.current,
            ...(overrides.location !== undefined ? { location: overrides.location } : {}),
            ...(overrides.lastPhoto !== undefined ? { lastPhoto: overrides.lastPhoto } : {}),
            ...(overrides.torchOn !== undefined ? { torchOn: overrides.torchOn } : {}),
          }),
        });
      } catch {
        // ignore telemetry sync failure
      }
    },
    [token, batteryInfo, micReady, notifReady]
  );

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

      const msgs =
        Array.isArray(payload.messages) && payload.messages.length
          ? payload.messages
          : [
              `⏰ টাস্ক অ্যালার্ম: ${payload.title}`,
              '🗣️ আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি।',
            ];

      msgs.forEach((msg, index) => {
        const timer = setTimeout(() => {
          setRevealedMessages((prev) => [...prev, msg]);
        }, index * 1100);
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

    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    audioRef.current.muted = true;
    audioRef.current.src =
      'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    audioRef.current
      .play()
      ?.then(() => {
        audioRef.current.pause();
        audioRef.current.muted = false;
      })
      .catch(() => {
        audioRef.current.muted = false;
      });

    playAlarmPreview();

    let nextNotif = notifReady;
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        nextNotif = perm === 'granted';
        setNotifReady(nextNotif);
      } catch {
        // ignore
      }
    }

    let nextMic = micReady;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        nextMic = true;
        setMicReady(true);
      } catch {
        nextMic = false;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.wakeLock?.request) {
      navigator.wakeLock
        .request('screen')
        .then((lock) => {
          wakeLockRef.current = lock;
        })
        .catch(() => {});
    }

    // Register Service Worker + Web Push so phone stays reachable even when browser closes
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window
    ) {
      if (!window.isSecureContext) {
        setPushStatus('insecure-http');
      } else {
        try {
          const reg = await navigator.serviceWorker.register('/sw.js');
          await navigator.serviceWorker.ready;
          const keyRes = await fetch(
            `${API_BASE_URL}/settings/phone-vapid-key?token=${encodeURIComponent(token)}`
          );
          if (keyRes.ok) {
            const { publicKey } = await keyRes.json();
            let sub = await reg.pushManager.getSubscription();
            if (!sub && publicKey) {
              sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey),
              });
            }
            if (sub) {
              await fetch(`${API_BASE_URL}/settings/phone-push-subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  token,
                  subscription: sub.toJSON(),
                  deviceName: detectDeviceName(),
                }),
              });
              setPushStatus('active');
            }
          }
        } catch {
          setPushStatus(Notification.permission === 'denied' ? 'denied' : 'unsupported');
        }
      }
    } else {
      setPushStatus('unsupported');
    }

    setActivated(true);
    const speakParam = searchParams.get('speak');
    if (speakParam) {
      speakBanglaOnPhone(speakParam);
    }
    setTimeout(() => reportPhoneStatus({ micReady: nextMic, notifReady: nextNotif }), 600);
  };

  useEffect(() => {
    if (!activated || typeof navigator === 'undefined' || !navigator.getBattery) return undefined;
    let batteryObj = null;

    const syncBattery = () => {
      if (!batteryObj) return;
      const level = Math.round(batteryObj.level * 100);
      const charging = Boolean(batteryObj.charging);
      setBatteryInfo({ level, charging });
      reportPhoneStatus({ battery: level, charging });
    };

    navigator
      .getBattery()
      .then((b) => {
        batteryObj = b;
        syncBattery();
        b.addEventListener('levelchange', syncBattery);
        b.addEventListener('chargingchange', syncBattery);
      })
      .catch(() => {});

    return () => {
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', syncBattery);
        batteryObj.removeEventListener('chargingchange', syncBattery);
      }
    };
  }, [activated, reportPhoneStatus]);

  useEffect(() => {
    if (!activated || !token) return undefined;

    const deviceName = encodeURIComponent(detectDeviceName());
    const clientId = encodeURIComponent(clientIdRef.current);
    const es = new EventSource(
      `${API_BASE_URL}/settings/phone-stream?token=${encodeURIComponent(token)}&clientId=${clientId}&deviceName=${deviceName}`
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
      reportPhoneStatus();
    });

    es.addEventListener('alarm', (event) => {
      try {
        triggerPhoneAlarm(JSON.parse(event.data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('remote-ring', (event) => {
      try {
        triggerPhoneAlarm(JSON.parse(event.data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('speak-message', (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([250, 120, 250]);
        }
        setChatExchanges((prev) => [
          ...prev,
          { role: 'assistant', content: `📢 ল্যাপটপ থেকে মেসেজ: ${payload.message}` },
        ]);
        speakBanglaOnPhone(payload.voiceText || payload.message);
      } catch {
        // ignore
      }
    });

    es.addEventListener('voice-message', (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([300, 120, 300]);
        }
        setChatExchanges((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `📩 ${payload.sender || 'Assistant'} (${payload.mode === 'voice' ? 'Voice Audio' : 'Text'}): ${payload.message}`,
          },
        ]);
        if (payload.mode === 'voice' && payload.audioUrl) {
          const audio = audioRef.current || new Audio();
          audioRef.current = audio;
          audio.muted = false;
          audio.volume = Math.min(1, Math.max(0, volumeRef.current / 100));
          audio.src = payload.audioUrl;
          audio.play().catch(() => speakBanglaOnPhone(payload.voiceText || payload.message));
        } else if (payload.mode === 'voice') {
          speakBanglaOnPhone(payload.voiceText || payload.message);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('stop-alarm', () => {
      stopAlarmPlayback();
      setActiveAlarm(null);
    });

    es.addEventListener('vibrate', () => {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([400, 150, 400, 150, 500]);
      }
      setChatExchanges((prev) => [
        ...prev,
        { role: 'assistant', content: '📳 ল্যাপটপ থেকে ভাইব্রেট কমান্ড এসেছে।' },
      ]);
    });

    es.addEventListener('chime', () => {
      playAlarmPreview();
      setChatExchanges((prev) => [
        ...prev,
        { role: 'assistant', content: '🔔 ল্যাপটপ থেকে অ্যালার্ট সাউন্ড বাজানো হয়েছে।' },
      ]);
    });

    es.addEventListener('wake-lock', (event) => {
      try {
        const { enabled } = JSON.parse(event.data || '{}');
        if (enabled && navigator.wakeLock?.request && !wakeLockRef.current) {
          navigator.wakeLock.request('screen').then((lock) => {
            wakeLockRef.current = lock;
          }).catch(() => {});
        } else if (!enabled && wakeLockRef.current) {
          wakeLockRef.current.release?.().catch(() => {});
          wakeLockRef.current = null;
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('sync-status', () => {
      reportPhoneStatus();
    });

    es.addEventListener('start-mic', () => {
      togglePhoneMicRef.current?.();
    });

    es.addEventListener('set-volume', (event) => {
      try {
        const { volume } = JSON.parse(event.data || '{}');
        const nextVol = Math.min(100, Math.max(0, Number(volume ?? 100)));
        volumeRef.current = nextVol;
        setPhoneVolume(nextVol);
        if (audioRef.current) audioRef.current.volume = nextVol / 100;
        reportPhoneStatus({ volume: nextVol });
        setChatExchanges((prev) => [
          ...prev,
          { role: 'assistant', content: `🔊 ভলিউম ${nextVol}% সেট করা হয়েছে।` },
        ]);
      } catch {
        // ignore
      }
    });

    es.addEventListener('get-location', () => {
      if (!navigator?.geolocation) {
        setError('এই ব্রাউজারে GPS Location সাপোর্ট নেই বা HTTPS প্রয়োজন।');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracy: Math.round(pos.coords.accuracy || 0),
            updatedAt: new Date().toISOString(),
          };
          reportPhoneStatus({ location: loc });
          setChatExchanges((prev) => [
            ...prev,
            { role: 'assistant', content: `📍 লোকেশন ল্যাপটপে পাঠানো হয়েছে (${loc.lat}, ${loc.lng})।` },
          ]);
        },
        (err) => {
          setError(`Location access error: ${err.message}`);
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    es.addEventListener('torch', async (event) => {
      try {
        const { enabled } = JSON.parse(event.data || '{}');
        if (!enabled) {
          torchStreamRef.current?.getTracks().forEach((t) => t.stop());
          torchStreamRef.current = null;
          reportPhoneStatus({ torchOn: false });
          return;
        }
        if (!navigator?.mediaDevices?.getUserMedia) {
          setError('Flashlight/Camera চালু করতে HTTPS বা ব্রাউজার পারমিশন প্রয়োজন।');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() || {};
        if (!caps.torch) {
          stream.getTracks().forEach((t) => t.stop());
          setError('এই ডিভাইস বা ব্রাউজারে Web Flashlight (torch) সাপোর্ট করে না।');
          return;
        }
        await track.applyConstraints({ advanced: [{ torch: true }] });
        torchStreamRef.current = stream;
        reportPhoneStatus({ torchOn: true });
      } catch (err) {
        setError(`Flashlight error: ${err?.message || 'Permission denied'}`);
      }
    });

    es.addEventListener('capture-photo', async () => {
      let stream = null;
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          setError('Camera চালু করতে HTTPS বা ক্যামেরা পারমিশন প্রয়োজন।');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        });
        const video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        await video.play();
        await new Promise((r) => setTimeout(r, 250));
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        canvas.getContext('2d').drawImage(video, 0, 0, 320, 240);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        await reportPhoneStatus({ lastPhoto: dataUrl });
        setChatExchanges((prev) => [
          ...prev,
          { role: 'assistant', content: '📷 ক্যামেরা স্ন্যাপশট ল্যাপটপে পাঠানো হয়েছে।' },
        ]);
      } catch (err) {
        setError(`Camera error: ${err?.message || 'Permission denied'}`);
      } finally {
        stream?.getTracks().forEach((t) => t.stop());
      }
    });

    es.addEventListener('clipboard', async (event) => {
      try {
        const { text } = JSON.parse(event.data || '{}');
        if (!text) return;
        await navigator.clipboard?.writeText(text).catch(() => {});
        setChatExchanges((prev) => [
          ...prev,
          { role: 'assistant', content: `📋 ক্লিপবোর্ড টেক্সট: ${text}` },
        ]);
      } catch {
        // ignore
      }
    });

    es.addEventListener('open-url', (event) => {
      try {
        const { url } = JSON.parse(event.data || '{}');
        if (!url) return;
        setRemoteLinkCard(url);
        if (/^(tel:|mailto:)/i.test(url)) {
          window.location.href = url;
        } else {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
      } catch {
        // ignore
      }
    });

    es.onerror = () => {
      setConnected(false);
    };

    const statusHeartbeat = setInterval(() => {
      reportPhoneStatus();
    }, 20000);

    return () => {
      clearInterval(statusHeartbeat);
      es.close();
      setConnected(false);
    };
  }, [activated, token, triggerPhoneAlarm, speakBanglaOnPhone, stopAlarmPlayback, reportPhoneStatus]);

  useEffect(() => {
    return () => {
      stopAlarmPlayback();
      torchStreamRef.current?.getTracks().forEach((t) => t.stop());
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

  const handlePhoneChat = async (text) => {
    const clean = String(text || '').trim();
    if (!clean || sendingChat) return;

    setSendingChat(true);
    setChatExchanges((prev) => [...prev, { role: 'user', content: clean }]);

    try {
      const res = await fetch(`${API_BASE_URL}/settings/phone-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, conversationId, message: clean }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || 'Assistant request failed');

      if (data.conversationId) setConversationId(data.conversationId);
      const reply = data.reply || '';
      setChatExchanges((prev) => [...prev, { role: 'assistant', content: reply }]);
      if (reply) speakBanglaOnPhone(reply);
    } catch (err) {
      setError(err.message || 'Could not reach assistant.');
    } finally {
      setSendingChat(false);
    }
  };

  const togglePhoneMic = () => {
    const SpeechRec =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec) {
      setError('এই ব্রাউজারে সরাসরি স্পিচ রেকগনিশন নেই; নিচের টেক্সট বক্সে লিখুন অথবা HTTPS ব্যবহার করুন।');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'bn-BD';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onstart = () => setIsListening(true);
      rec.onend = () => setIsListening(false);
      rec.onerror = () => setIsListening(false);
      rec.onresult = (e) => {
        const spoken = e.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) handlePhoneChat(spoken);
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  togglePhoneMicRef.current = togglePhoneMic;

  return (
    <div className="min-h-screen bg-[#070B14] hud-grid-bg text-[#F8FAFC] flex items-center justify-center p-4">
      <div className="jarvis-glass w-full max-w-md rounded-3xl p-6 space-y-5 border-[#00D9FF]/30">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#00D9FF]/15 border border-[#00D9FF]/40 flex items-center justify-center text-[#00D9FF]">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                Phone Link &amp; Alarm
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

        {/* Live Phone Permissions & Telemetry Badges */}
        {activated && (
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            {batteryInfo.level !== null && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#0D1424] border border-white/10 px-2.5 py-1 text-[#00D9FF]">
                <Battery className="w-3.5 h-3.5" />
                {batteryInfo.level}%{batteryInfo.charging ? ' ⚡' : ''}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                micReady
                  ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#22C55E]'
                  : 'bg-white/5 border-white/10 text-[#94A3B8]'
              }`}
            >
              Mic: {micReady ? 'Allowed' : 'Prompt/HTTP'}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                notifReady
                  ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#22C55E]'
                  : 'bg-white/5 border-white/10 text-[#94A3B8]'
              }`}
            >
              Alert: {notifReady ? 'Allowed' : 'In-App'}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                pushStatus === 'active'
                  ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#22C55E]'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              Background: {pushStatus === 'active' ? 'Browser-Closed OK' : pushStatus === 'insecure-http' ? 'Needs HTTPS' : 'Tab Open'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0D1424] px-2.5 py-1 text-[#00D9FF]">
              Vol: {phoneVolume}%
            </span>
          </div>
        )}

        {remoteLinkCard && (
          <div className="rounded-xl border border-[#00D9FF]/35 bg-[#00D9FF]/10 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
            <a
              href={remoteLinkCard}
              target="_blank"
              rel="noreferrer"
              className="text-[#00D9FF] underline truncate"
            >
              Open Sent Link: {remoteLinkCard}
            </a>
            <button type="button" onClick={() => setRemoteLinkCard('')} className="text-[#94A3B8]">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activated && pushStatus === 'insecure-http' && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-200 leading-relaxed">
            <strong>ব্রাউজার বন্ধ থাকলেও ব্যাকগ্রাউন্ড পুশ পেতে:</strong> মোবাইল Chrome নিরাপত্তার কারণে কেবল <code>https://</code> লিংকে (যেমন Cloudflare Tunnel / ngrok) অথবা Chrome flag-এ Service Worker পুশ চালু করতে দেয়। অথবা Twilio SMS/Call সেটআপ করলে ইন্টারনেট/ব্রাউজার ছাড়াই ফোনে কল ও মেসেজ যাবে।
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {!activated ? (
          <div className="space-y-4 text-center py-4">
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              ফোনে কোনো অ্যাপ ইনস্টল না করেই ল্যাপটপের সাথে ফোনের অডিও, অ্যালার্ম, বাংলা ভয়েস, নোটিফিকেশন ও অ্যাসিস্ট্যান্ট লিংক চালু করতে নিচের বাটনে ট্যাপ করুন:
            </p>
            <button
              type="button"
              onClick={handleActivatePhone}
              className="jarvis-btn-primary w-full py-3.5 text-base"
            >
              <Volume2 className="w-5 h-5" />
              Grant Phone Access &amp; Activate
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
          <div className="rounded-2xl border border-[#00D9FF]/20 bg-[#0D1424]/70 p-5 text-center space-y-2">
            <BellRing className="w-7 h-7 text-[#22C55E] mx-auto animate-pulse" />
            <p className="text-sm font-medium text-white">Phone Linked &amp; Ready</p>
            <p className="text-xs text-[#94A3B8]">
              ল্যাপটপে টাস্কের সময় হলে বা রিমোট কমান্ড পাঠালে ফোনে অ্যালার্ম বাজবে ও বাংলা ভয়েস বলবে।
            </p>
          </div>
        )}

        {/* Two-way Assistant Chat / Voice from Phone */}
        {activated && (
          <div className="pt-2 border-t border-white/10 space-y-3">
            {chatExchanges.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {chatExchanges.slice(-6).map((item, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      item.role === 'user'
                        ? 'bg-[#00D9FF]/15 border border-[#00D9FF]/30 ml-6 text-white'
                        : 'bg-[#0D1424] border border-white/10 mr-6 text-[#E2E8F0]'
                    }`}
                  >
                    {item.content}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                const txt = chatInput;
                setChatInput('');
                handlePhoneChat(txt);
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={togglePhoneMic}
                className={`p-2.5 rounded-xl border shrink-0 ${
                  isListening
                    ? 'bg-[#22C55E]/20 border-[#22C55E] text-[#22C55E]'
                    : 'bg-[#111C30] border-[#00D9FF]/25 text-[#94A3B8]'
                }`}
                title="Speak from phone"
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask Personal Assistant from phone..."
                className="jarvis-input py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || sendingChat}
                className="jarvis-btn-primary py-2 px-3 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
