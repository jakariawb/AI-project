import { motion } from 'framer-motion';

const STATE_CONFIG = {
  idle: {
    label: 'STANDBY',
    ringColor: 'border-[#00D9FF]/40',
    glow: '0 0 36px rgba(0, 217, 255, 0.25)',
    pulseScale: [1, 1.04, 1],
    duration: 4,
  },
  listening: {
    label: 'LISTENING',
    ringColor: 'border-[#22C55E]/70',
    glow: '0 0 48px rgba(34, 197, 94, 0.45)',
    pulseScale: [1, 1.12, 1],
    duration: 1.2,
  },
  thinking: {
    label: 'PROCESSING',
    ringColor: 'border-[#7C3AED]/75',
    glow: '0 0 48px rgba(124, 58, 237, 0.45)',
    pulseScale: [1, 1.08, 1],
    duration: 1.4,
  },
  speaking: {
    label: 'SPEAKING',
    ringColor: 'border-[#00D9FF]/85',
    glow: '0 0 54px rgba(0, 217, 255, 0.5)',
    pulseScale: [1, 1.14, 1],
    duration: 0.9,
  },
};

export default function JarvisOrb({ state = 'idle', size = 'md', onClick }) {
  const cfg = STATE_CONFIG[state] || STATE_CONFIG.idle;
  const dims =
    size === 'lg'
      ? 'w-44 h-44 sm:w-52 sm:h-52'
      : size === 'sm'
      ? 'w-20 h-20'
      : 'w-32 h-32';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`JARVIS Orb status: ${cfg.label}`}
      className={`relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] ${dims} ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Outer dashed holographic ring */}
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: state === 'thinking' ? 6 : 18, ease: 'linear' }}
        className={`absolute inset-0 rounded-full border-2 border-dashed ${cfg.ringColor}`}
      />

      {/* Counter-rotating inner ring */}
      <motion.div
        animate={{ rotate: -360 }}
        transition={{ repeat: Infinity, duration: state === 'thinking' ? 4 : 12, ease: 'linear' }}
        className="absolute inset-3 rounded-full border border-[#7C3AED]/45"
      />

      {/* Pulsing core */}
      <motion.div
        animate={{ scale: cfg.pulseScale }}
        transition={{ repeat: Infinity, duration: cfg.duration, ease: 'easeInOut' }}
        style={{ boxShadow: cfg.glow }}
        className="relative flex flex-col items-center justify-center w-[68%] h-[68%] rounded-full bg-gradient-to-br from-[#00D9FF]/25 via-[#111C30] to-[#7C3AED]/30 border border-[#00D9FF]/50 backdrop-blur-md"
      >
        <div className="w-3 h-3 rounded-full bg-[#00D9FF] shadow-[0_0_16px_#00D9FF] mb-1.5" />
        {size !== 'sm' && (
          <span className="font-mono text-[10px] tracking-[0.2em] text-[#00D9FF] font-semibold">
            {cfg.label}
          </span>
        )}
      </motion.div>
    </button>
  );
}
