import { motion } from 'framer-motion';

const STATE_CONFIG = {
  idle: {
    label: 'STANDBY',
    accent: '#00D9FF',
    ringBorder: 'border-[#00D9FF]/35',
    visorBorder: 'border-[#00D9FF]/45',
    glow: '0 0 32px rgba(0, 217, 255, 0.22)',
    eyeClass: 'bg-[#00D9FF] shadow-[0_0_12px_#00D9FF]',
    mouthClass: 'bg-[#00D9FF]/80 shadow-[0_0_8px_rgba(0,217,255,0.6)]',
    earClass: 'bg-[#00D9FF]/40 border-[#00D9FF]/50',
  },
  listening: {
    label: 'LISTENING',
    accent: '#22C55E',
    ringBorder: 'border-[#22C55E]/70',
    visorBorder: 'border-[#22C55E]/70',
    glow: '0 0 46px rgba(34, 197, 94, 0.42)',
    eyeClass: 'bg-[#22C55E] shadow-[0_0_14px_#22C55E]',
    mouthClass: 'bg-[#22C55E] shadow-[0_0_10px_rgba(34,197,94,0.8)]',
    earClass: 'bg-[#22C55E]/50 border-[#22C55E]',
  },
  thinking: {
    label: 'THINKING',
    accent: '#A855F7',
    ringBorder: 'border-[#A855F7]/70',
    visorBorder: 'border-[#A855F7]/70',
    glow: '0 0 46px rgba(168, 85, 247, 0.42)',
    eyeClass: 'bg-[#C084FC] shadow-[0_0_14px_#A855F7]',
    mouthClass: 'bg-[#A855F7] shadow-[0_0_10px_rgba(168,85,247,0.8)]',
    earClass: 'bg-[#A855F7]/45 border-[#A855F7]',
  },
  speaking: {
    label: 'SPEAKING',
    accent: '#00D9FF',
    ringBorder: 'border-[#00D9FF]/90',
    visorBorder: 'border-[#00D9FF]/90',
    glow: '0 0 54px rgba(0, 217, 255, 0.55)',
    eyeClass: 'bg-[#38BDF8] shadow-[0_0_16px_#00D9FF]',
    mouthClass: 'bg-[#00D9FF] shadow-[0_0_12px_rgba(0,217,255,0.9)]',
    earClass: 'bg-[#00D9FF]/60 border-[#00D9FF]',
  },
  muted: {
    label: 'MUTED',
    accent: '#F59E0B',
    ringBorder: 'border-amber-500/45',
    visorBorder: 'border-amber-500/45',
    glow: '0 0 28px rgba(245, 158, 11, 0.25)',
    eyeClass: 'bg-amber-400/75 shadow-[0_0_8px_rgba(245,158,11,0.5)]',
    mouthClass: 'bg-amber-400/50',
    earClass: 'bg-amber-500/20 border-amber-500/45',
  },
};

const MOUTH_BAR_COUNT = 9;

export default function JarvisOrb({
  state = 'idle',
  size = 'md',
  voiceLevel = 0,
  voiceBands = [],
  onClick,
}) {
  const cfg = STATE_CONFIG[state] || STATE_CONFIG.idle;
  const clampedLevel = Math.max(0, Math.min(1, Number(voiceLevel) || 0));
  const hasLiveVoice = clampedLevel > 0.02 || voiceBands.some((b) => b > 0.02);

  const dims =
    size === 'lg'
      ? 'w-52 h-52 sm:w-60 sm:h-60'
      : size === 'sm'
      ? 'w-20 h-20'
      : 'w-32 h-32';

  const headTilt =
    state === 'speaking' && voiceBands.length >= 9
      ? (voiceBands[0] - voiceBands[8]) * 4
      : state === 'listening'
      ? clampedLevel * 2
      : 0;

  const headScale =
    state === 'speaking' || state === 'listening' ? 1 + clampedLevel * 0.055 : 1;

  const headBobY =
    state === 'speaking' || state === 'listening' ? -clampedLevel * 6 : 0;

  const mouthMaxPx = size === 'lg' ? 28 : size === 'md' ? 16 : 8;
  const mouthMinPx = size === 'lg' ? 4 : 3;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Personal Assistant Robot status: ${cfg.label}`}
      className={`relative flex items-center justify-center rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] ${dims} ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Outer holographic halo ring */}
      <motion.div
        animate={{
          rotate: 360,
          scale: state === 'speaking' || state === 'listening' ? 1 + clampedLevel * 0.09 : 1,
        }}
        transition={{
          rotate: { repeat: Infinity, duration: state === 'thinking' ? 5 : 16, ease: 'linear' },
          scale: { duration: 0.08 },
        }}
        className={`absolute inset-1 rounded-full border border-dashed ${cfg.ringBorder}`}
      />

      {/* Voice-reactive pulse aura */}
      {(state === 'speaking' || state === 'listening') && (
        <motion.div
          animate={{
            scale: 0.92 + clampedLevel * 0.24,
            opacity: 0.2 + clampedLevel * 0.65,
          }}
          transition={{ duration: 0.07 }}
          style={{ borderColor: cfg.accent }}
          className="absolute inset-2 rounded-full border-2 pointer-events-none"
        />
      )}

      {/* Robot Head + Antenna + Ears */}
      <motion.div
        animate={
          state === 'idle'
            ? { y: [0, -4, 0], rotate: 0, scale: 1 }
            : { y: headBobY, rotate: headTilt, scale: headScale }
        }
        transition={
          state === 'idle'
            ? { repeat: Infinity, duration: 3.4, ease: 'easeInOut' }
            : { type: 'spring', stiffness: 280, damping: 18 }
        }
        className="relative flex flex-col items-center justify-center w-[78%] h-[78%]"
      >
        {/* Top Antenna */}
        <div className="flex flex-col items-center -mb-1 z-10">
          <motion.div
            animate={{
              scale:
                state === 'speaking' || state === 'listening'
                  ? 1 + clampedLevel * 0.55
                  : state === 'thinking'
                  ? [1, 1.35, 1]
                  : [1, 1.15, 1],
            }}
            transition={
              state === 'speaking' || state === 'listening'
                ? { duration: 0.08 }
                : { repeat: Infinity, duration: state === 'thinking' ? 0.7 : 2.2 }
            }
            style={{ backgroundColor: cfg.accent, boxShadow: `0 0 14px ${cfg.accent}` }}
            className={size === 'sm' ? 'w-1.5 h-1.5 rounded-full' : 'w-2.5 h-2.5 rounded-full'}
          />
          <div
            className={`w-0.5 bg-gradient-to-b from-white/70 to-[#00D9FF]/30 ${
              size === 'sm' ? 'h-1.5' : 'h-3'
            }`}
          />
        </div>

        {/* Robot Head Body + Side Ear Pods */}
        <div className="relative flex items-center justify-center w-full flex-1">
          {/* Left Ear Audio Sensor */}
          <motion.div
            animate={{
              scaleY: state === 'listening' || state === 'speaking' ? 1 + clampedLevel * 0.28 : 1,
              x: state === 'listening' ? -clampedLevel * 3 : 0,
            }}
            transition={{ duration: 0.07 }}
            className={`-mr-1 rounded-l-xl border ${cfg.earClass} ${
              size === 'sm' ? 'w-1.5 h-5' : size === 'md' ? 'w-2.5 h-9' : 'w-3.5 h-14'
            }`}
          />

          {/* Metallic Robot Helmet */}
          <div
            style={{ boxShadow: cfg.glow }}
            className={`relative flex flex-col items-center justify-between w-[84%] h-full rounded-[1.8rem] bg-gradient-to-b from-[#1A2942] via-[#0F192D] to-[#091120] border-2 ${cfg.visorBorder} p-2 sm:p-3 overflow-hidden`}
          >
            {/* Subtle top metallic highlight */}
            <div className="w-2/3 h-0.5 rounded-full bg-white/15 shrink-0" />

            {/* Dark Cyber Visor Screen */}
            <div className="w-full flex-1 my-1 rounded-2xl bg-[#050912]/95 border border-white/10 flex flex-col items-center justify-center gap-2 sm:gap-3 px-2 py-1.5 relative overflow-hidden">
              {/* Subtle scanline sheen */}
              <div className="absolute inset-0 bg-gradient-to-b from-[#00D9FF]/5 via-transparent to-transparent pointer-events-none" />

              {/* Expressive Robot Eyes */}
              <div className="flex items-center justify-center gap-3 sm:gap-6 z-10">
                {[0, 1].map((eyeIdx) => (
                  <motion.div
                    key={eyeIdx}
                    animate={
                      state === 'muted'
                        ? { scaleY: 0.25, x: 0 }
                        : state === 'thinking'
                        ? { x: [-4, 4, -4], scaleY: [0.9, 1.05, 0.9] }
                        : state === 'speaking'
                        ? {
                            scaleY: 0.85 + clampedLevel * 0.45,
                            scaleX: 1 + clampedLevel * 0.12,
                            y: -clampedLevel * 2,
                          }
                        : state === 'listening'
                        ? {
                            scaleY: 1 + clampedLevel * 0.3,
                            scaleX: 1 + clampedLevel * 0.1,
                            x: 0,
                          }
                        : {
                            scaleY: [1, 1, 1, 0.1, 1],
                            x: 0,
                          }
                    }
                    transition={
                      state === 'idle'
                        ? { repeat: Infinity, duration: 3.6, times: [0, 0.72, 0.84, 0.88, 0.94] }
                        : state === 'thinking'
                        ? { repeat: Infinity, duration: 1.1, ease: 'easeInOut' }
                        : { duration: 0.08 }
                    }
                    className={`${cfg.eyeClass} rounded-full ${
                      size === 'sm'
                        ? 'w-2 h-2'
                        : size === 'md'
                        ? 'w-3 h-3.5'
                        : 'w-4 h-5 sm:w-5 sm:h-6'
                    }`}
                  />
                ))}
              </div>

              {/* Voice-Synced Robot Equalizer Mouth */}
              {size !== 'sm' && (
                <div
                  className="flex items-center justify-center gap-1 z-10"
                  style={{ height: mouthMaxPx }}
                >
                  {Array.from({ length: MOUTH_BAR_COUNT }).map((_, i) => {
                    const centerDist = Math.abs(i - (MOUTH_BAR_COUNT - 1) / 2);
                    const centerBoost = 1 - centerDist * 0.14;
                    const bandVal =
                      typeof voiceBands[i] === 'number' ? voiceBands[i] : clampedLevel * centerBoost;

                    const dynamicHeight = hasLiveVoice
                      ? Math.round(mouthMinPx + bandVal * (mouthMaxPx - mouthMinPx))
                      : state === 'thinking'
                      ? Math.round(mouthMinPx + 4)
                      : mouthMinPx;

                    return (
                      <motion.span
                        key={i}
                        animate={
                          state === 'thinking'
                            ? {
                                height: [mouthMinPx, Math.round(mouthMaxPx * 0.55), mouthMinPx],
                                opacity: [0.45, 1, 0.45],
                              }
                            : {
                                height: dynamicHeight,
                                opacity: hasLiveVoice ? 0.95 : 0.55,
                              }
                        }
                        transition={
                          state === 'thinking'
                            ? { repeat: Infinity, duration: 0.8, delay: i * 0.06 }
                            : { duration: 0.06 }
                        }
                        className={`rounded-full ${cfg.mouthClass} ${
                          size === 'lg' ? 'w-1.5' : 'w-1'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Chin Status Plate */}
            {size !== 'sm' && (
              <span
                style={{ color: cfg.accent }}
                className="font-mono text-[9px] sm:text-[10px] tracking-[0.22em] font-semibold shrink-0"
              >
                {cfg.label}
              </span>
            )}
          </div>

          {/* Right Ear Audio Sensor */}
          <motion.div
            animate={{
              scaleY: state === 'listening' || state === 'speaking' ? 1 + clampedLevel * 0.28 : 1,
              x: state === 'listening' ? clampedLevel * 3 : 0,
            }}
            transition={{ duration: 0.07 }}
            className={`-ml-1 rounded-r-xl border ${cfg.earClass} ${
              size === 'sm' ? 'w-1.5 h-5' : size === 'md' ? 'w-2.5 h-9' : 'w-3.5 h-14'
            }`}
          />
        </div>
      </motion.div>
    </button>
  );
}
