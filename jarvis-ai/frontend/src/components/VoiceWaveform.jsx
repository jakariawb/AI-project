import { motion } from 'framer-motion';

const BAR_COUNT = 20;

export default function VoiceWaveform({ active = false, mode = 'idle' }) {
  const barColor =
    mode === 'listening'
      ? 'bg-[#22C55E]'
      : mode === 'speaking'
      ? 'bg-[#00D9FF]'
      : 'bg-[#00D9FF]/35';

  return (
    <div
      className="flex items-center justify-center gap-1 h-12 px-4"
      aria-label={active ? `Voice waveform active (${mode})` : 'Voice waveform standby'}
    >
      {Array.from({ length: BAR_COUNT }).map((_, i) => {
        const peak = 18 + ((i * 11) % 26);
        return (
          <motion.span
            key={i}
            className={`w-1 rounded-full ${barColor}`}
            animate={
              active
                ? {
                    height: [6, peak, 8, Math.max(10, peak - 8), 6],
                    opacity: [0.65, 1, 0.75, 1, 0.65],
                  }
                : { height: 6, opacity: 0.4 }
            }
            transition={
              active
                ? {
                    repeat: Infinity,
                    duration: 0.8 + (i % 5) * 0.14,
                    delay: i * 0.04,
                    ease: 'easeInOut',
                  }
                : { duration: 0.3 }
            }
          />
        );
      })}
    </div>
  );
}
