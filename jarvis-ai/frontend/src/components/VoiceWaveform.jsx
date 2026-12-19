import { motion } from 'framer-motion';

const BAR_COUNT = 18;

export default function VoiceWaveform({
  active = false,
  mode = 'idle',
  voiceLevel = 0,
  voiceBands = [],
}) {
  const barColor =
    mode === 'listening'
      ? 'bg-[#22C55E]'
      : mode === 'speaking'
      ? 'bg-[#00D9FF]'
      : 'bg-[#00D9FF]/35';

  const clampedLevel = Math.max(0, Math.min(1, Number(voiceLevel) || 0));
  const hasLiveAudio = active && (clampedLevel > 0.02 || voiceBands.some((b) => b > 0.02));

  return (
    <div
      className="flex items-center justify-center gap-1 h-12 px-4"
      aria-label={active ? `Voice waveform active (${mode})` : 'Voice waveform standby'}
    >
      {Array.from({ length: BAR_COUNT }).map((_, i) => {
        // Mirror bands symmetrically from center outward so waveform follows voice energy naturally
        const half = (BAR_COUNT - 1) / 2;
        const distRatio = Math.abs(i - half) / half;
        const bandIdx = voiceBands.length
          ? Math.min(voiceBands.length - 1, Math.floor((i / BAR_COUNT) * voiceBands.length))
          : 0;
        const bandEnergy = voiceBands.length
          ? (voiceBands[bandIdx] + clampedLevel * (1 - distRatio * 0.45)) * 0.55
          : clampedLevel * (1 - distRatio * 0.45);

        const liveHeight = Math.round(6 + Math.min(1, bandEnergy) * 34);

        return (
          <motion.span
            key={i}
            className={`w-1 rounded-full ${barColor}`}
            animate={
              hasLiveAudio
                ? { height: liveHeight, opacity: 0.75 + Math.min(0.25, bandEnergy * 0.4) }
                : active
                ? {
                    height: [6, 12, 6],
                    opacity: [0.45, 0.85, 0.45],
                  }
                : { height: 6, opacity: 0.35 }
            }
            transition={
              hasLiveAudio
                ? { duration: 0.06, ease: 'easeOut' }
                : active
                ? {
                    repeat: Infinity,
                    duration: 1.1,
                    delay: i * 0.05,
                    ease: 'easeInOut',
                  }
                : { duration: 0.25 }
            }
          />
        );
      })}
    </div>
  );
}
