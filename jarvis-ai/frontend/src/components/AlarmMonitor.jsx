import { useState, useEffect, useCallback, useRef } from 'react';
import { BellRing, AlarmClock, CheckCircle2, X, Clock } from 'lucide-react';
import { taskService, noteService, aiService } from '../services/jarvisApi';
import { useToast } from '../context/ToastContext';
import {
  startAlarmLoop,
  stopAlarmLoop,
  computeNextRepeatDate,
} from '../utils/alarmSound';

export default function AlarmMonitor() {
  const { showToast } = useToast();
  const [scheduledItems, setScheduledItems] = useState([]);
  const [ringingItem, setRingingItem] = useState(null);

  const triggeredKeysRef = useRef(new Set());
  const ringingRef = useRef(null);
  const voiceAudioRef = useRef(null);
  const voiceUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);

  useEffect(() => {
    ringingRef.current = ringingItem;
  }, [ringingItem]);

  const stopAlarmAudio = useCallback(() => {
    stopAlarmLoop();
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.removeAttribute('src');
      voiceAudioRef.current.load?.();
    }
    if (voiceUrlRef.current) {
      URL.revokeObjectURL(voiceUrlRef.current);
      voiceUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const loadScheduledAlarms = useCallback(async () => {
    try {
      const [taskRes, noteRes] = await Promise.all([taskService.list(), noteService.list()]);
      const taskAlarms = (taskRes.tasks || [])
        .filter((t) => t.status !== 'completed' && t.alarmEnabled && t.reminderAt && !t.alarmTriggeredAt)
        .map((t) => ({ ...t, itemType: 'task' }));

      const noteAlarms = (noteRes.notes || [])
        .filter((n) => n.alarmEnabled && n.reminderAt && !n.alarmTriggeredAt)
        .map((n) => ({ ...n, itemType: 'note' }));

      setScheduledItems([...taskAlarms, ...noteAlarms]);
    } catch {
      // ignore background poll failures
    }
  }, []);

  useEffect(() => {
    loadScheduledAlarms();
    const pollTimer = setInterval(loadScheduledAlarms, 15000);
    const onAlarmsUpdated = () => loadScheduledAlarms();
    window.addEventListener('nexus:alarms-updated', onAlarmsUpdated);
    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('nexus:alarms-updated', onAlarmsUpdated);
    };
  }, [loadScheduledAlarms]);

  const speakBanglaAlarm = useCallback(async (item) => {
    const banglaText =
      item.itemType === 'note'
        ? `আপনার নোট রিমাইন্ডারের সময় হয়ে গেছে, আপনি আপনার কাজ কমপ্লিট করার জন্য রেডি। ${item.title}।`
        : `আপনার টাস্ক সময় হয়ে গেছে, আপনি আপনার টাস্ক কমপ্লিট করার জন্য রেডি। ${item.title}।`;

    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
    }
    const controller = new AbortController();
    ttsAbortRef.current = controller;

    try {
      const blob = await aiService.tts({ text: banglaText, lang: 'bn' }, controller.signal);
      if (!ringingRef.current) return;

      if (voiceUrlRef.current) {
        URL.revokeObjectURL(voiceUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(blob);
      voiceUrlRef.current = objectUrl;

      const audio = voiceAudioRef.current || new Audio();
      voiceAudioRef.current = audio;
      audio.src = objectUrl;
      await audio.play();
    } catch {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && ringingRef.current) {
        try {
          const msg = new SpeechSynthesisUtterance(banglaText);
          msg.lang = 'bn-BD';
          window.speechSynthesis.speak(msg);
        } catch {
          // ignore speech fallback failure
        }
      }
    } finally {
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
    }
  }, []);

  const announceAlarm = useCallback(
    (item) => {
      startAlarmLoop();
      speakBanglaAlarm(item);

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`⏰ Personal Assistant ${item.itemType === 'task' ? 'টাস্ক' : 'নোট'} অ্যালার্ম`, {
            body: `${item.title} — এখনই সময় হয়েছে!`,
          });
        } catch {
          // ignore notification restriction
        }
      }
    },
    [speakBanglaAlarm]
  );

  // Check every second if any alarm timestamp has arrived
  useEffect(() => {
    const ticker = setInterval(() => {
      if (ringingRef.current) return;
      const now = Date.now();

      for (const item of scheduledItems) {
        const key = `${item.itemType}:${item._id}:${item.reminderAt}`;
        if (triggeredKeysRef.current.has(key)) continue;

        const targetMs = new Date(item.reminderAt).getTime();
        if (!Number.isNaN(targetMs) && targetMs <= now) {
          triggeredKeysRef.current.add(key);
          setRingingItem(item);
          announceAlarm(item);
          break;
        }
      }
    }, 1000);

    return () => clearInterval(ticker);
  }, [scheduledItems, announceAlarm]);

  useEffect(() => {
    return () => stopAlarmAudio();
  }, [stopAlarmAudio]);

  const updateItem = async (item, payload) => {
    if (item.itemType === 'task') {
      await taskService.update(item._id, payload);
    } else {
      await noteService.update(item._id, payload);
    }
    window.dispatchEvent(new CustomEvent('nexus:alarms-updated'));
  };

  const handleSnooze = async (minutes) => {
    if (!ringingItem) return;
    const current = ringingItem;
    stopAlarmAudio();
    setRingingItem(null);

    const nextTime = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    try {
      await updateItem(current, {
        reminderAt: nextTime,
        alarmEnabled: true,
        alarmTriggeredAt: null,
      });
      showToast(`Snoozed "${current.title}" for ${minutes} minutes.`, 'info');
      loadScheduledAlarms();
    } catch {
      showToast('Failed to snooze alarm.', 'error');
    }
  };

  const handleDismiss = async () => {
    if (!ringingItem) return;
    const current = ringingItem;
    stopAlarmAudio();
    setRingingItem(null);

    try {
      if (current.alarmRepeat && current.alarmRepeat !== 'none') {
        const nextRepeat = computeNextRepeatDate(current.reminderAt, current.alarmRepeat);
        await updateItem(current, {
          reminderAt: nextRepeat ? nextRepeat.toISOString() : current.reminderAt,
          alarmEnabled: true,
          alarmTriggeredAt: null,
        });
        showToast(
          `Alarm dismissed. Next ${current.alarmRepeat} alarm set for ${nextRepeat?.toLocaleString()}.`,
          'success'
        );
      } else {
        await updateItem(current, {
          alarmEnabled: false,
          alarmTriggeredAt: new Date().toISOString(),
        });
      }
      loadScheduledAlarms();
    } catch {
      showToast('Failed to dismiss alarm.', 'error');
    }
  };

  const handleMarkDone = async () => {
    if (!ringingItem || ringingItem.itemType !== 'task') return;
    const current = ringingItem;
    stopAlarmAudio();
    setRingingItem(null);

    try {
      await taskService.update(current._id, {
        status: 'completed',
        alarmEnabled: false,
        alarmTriggeredAt: new Date().toISOString(),
      });
      window.dispatchEvent(new CustomEvent('nexus:alarms-updated'));
      showToast(`Task "${current.title}" marked completed.`, 'success');
      loadScheduledAlarms();
    } catch {
      showToast('Could not complete task.', 'error');
    }
  };

  if (!ringingItem) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="jarvis-glass w-full max-w-md rounded-2xl border-2 border-[#00D9FF]/60 p-6 shadow-[0_0_50px_rgba(0,217,255,0.35)] space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#00D9FF]/20 border border-[#00D9FF]/50 flex items-center justify-center text-[#00D9FF] animate-bounce">
              <BellRing className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#00D9FF]">
                {ringingItem.itemType === 'task' ? 'Task Alarm' : 'Note Alarm'}
                {ringingItem.alarmRepeat && ringingItem.alarmRepeat !== 'none'
                  ? ` • ${ringingItem.alarmRepeat}`
                  : ''}
              </p>
              <h2 className="font-display text-lg font-bold text-white leading-snug">
                {ringingItem.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss alarm"
            className="text-[#94A3B8] hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {(ringingItem.description || ringingItem.content) && (
          <p className="text-sm text-[#94A3B8] bg-[#0D1424]/80 border border-white/10 rounded-xl p-3 max-h-28 overflow-y-auto">
            {ringingItem.description || ringingItem.content}
          </p>
        )}

        <div className="flex items-center gap-2 text-xs font-mono text-[#00D9FF]">
          <Clock className="w-4 h-4" />
          <span>Scheduled: {new Date(ringingItem.reminderAt).toLocaleString()}</span>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleSnooze(5)}
            className="jarvis-btn-secondary text-xs py-2 px-3"
          >
            <AlarmClock className="w-4 h-4 text-amber-300" />
            Snooze 5m
          </button>
          <button
            type="button"
            onClick={() => handleSnooze(10)}
            className="jarvis-btn-secondary text-xs py-2 px-3"
          >
            <AlarmClock className="w-4 h-4 text-amber-300" />
            Snooze 10m
          </button>
          {ringingItem.itemType === 'task' && (
            <button
              type="button"
              onClick={handleMarkDone}
              className="jarvis-btn-secondary text-xs py-2 px-3 border-[#22C55E]/40 text-[#22C55E]"
            >
              <CheckCircle2 className="w-4 h-4" />
              Mark Done
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="jarvis-btn-primary text-xs py-2 px-4 ml-auto"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
