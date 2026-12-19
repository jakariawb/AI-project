let alarmCtx = null;
let alarmInterval = null;

const playSingleChime = () => {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!alarmCtx) {
      alarmCtx = new AudioCtx();
    }
    if (alarmCtx.state === 'suspended') {
      alarmCtx.resume().catch(() => {});
    }

    const now = alarmCtx.currentTime;
    const notes = [880, 1174.66, 1318.51]; // A5 -> D6 -> E6 futuristic chime

    notes.forEach((freq, idx) => {
      const osc = alarmCtx.createOscillator();
      const gain = alarmCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.36);

      osc.connect(gain);
      gain.connect(alarmCtx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });
  } catch {
    // ignore Web Audio failure in restricted environments
  }
};

export const playAlarmPreview = () => {
  playSingleChime();
};

export const startAlarmLoop = () => {
  stopAlarmLoop();
  playSingleChime();
  alarmInterval = setInterval(playSingleChime, 1800);
};

export const stopAlarmLoop = () => {
  if (alarmInterval) {
    clearInterval(alarmInterval);
    alarmInterval = null;
  }
};

export const computeNextRepeatDate = (baseDate, repeatMode) => {
  const next = new Date(baseDate || Date.now());
  if (Number.isNaN(next.getTime())) return null;

  const now = new Date();
  if (repeatMode === 'daily') {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getTime() <= now.getTime());
    return next;
  }

  if (repeatMode === 'weekdays') {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() === 0 || next.getDay() === 6 || next.getTime() <= now.getTime());
    return next;
  }

  return null;
};

export const formatCountdown = (targetDate, nowMs = Date.now()) => {
  if (!targetDate) return '';
  const diffMs = new Date(targetDate).getTime() - nowMs;
  if (Number.isNaN(diffMs)) return '';
  if (diffMs <= 0) return 'Alarm due now!';

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) return `in ${days}d ${hours}h`;
  if (hours > 0) return `in ${hours}h ${mins}m`;
  if (mins > 0) return `in ${mins}m ${secs}s`;
  return `in ${secs}s`;
};

export const toLocalDateTimeInput = (dateInput) => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
