import { useEffect, useState } from 'react';

interface BreathingOrbProps {
  isPlaying: boolean;
  primaryColor?: string;
  secondaryColor?: string;
  nightMode?: boolean;
  reducedMotion?: boolean;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

export function BreathingOrb({
  isPlaying,
  primaryColor = '#F47D31',
  secondaryColor = '#FF9E44',
  nightMode = false,
  reducedMotion = false,
  size = 'lg',
  label,
}: BreathingOrbProps) {
  const [phase, setPhase] = useState<'inhale' | 'exhale'>('inhale');
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemReducedMotion(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      setPhase('inhale');
      return;
    }
    const interval = window.setInterval(() => {
      setPhase((prev) => (prev === 'inhale' ? 'exhale' : 'inhale'));
    }, 4000);
    return () => window.clearInterval(interval);
  }, [isPlaying]);

  const shouldReduceMotion = reducedMotion || systemReducedMotion;

  const dimensions =
    size === 'sm'
      ? 'w-20 h-20'
      : size === 'md'
        ? 'w-36 h-36'
        : 'w-52 h-52 sm:w-60 sm:h-60';

  const outerColor = nightMode ? '#334155' : secondaryColor;
  const innerColor = nightMode ? '#6366F1' : primaryColor;

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <div className={`relative flex items-center justify-center ${dimensions}`}>
        {/* Outer soft halo */}
        <div
          className={`absolute inset-0 rounded-full blur-2xl transition-opacity duration-1000 ${
            isPlaying && !shouldReduceMotion ? 'animate-orb-breathe' : ''
          }`}
          style={{
            background: `radial-gradient(circle, ${outerColor}55 0%, transparent 72%)`,
            opacity: isPlaying ? 0.85 : 0.45,
          }}
        />

        {/* Middle breathing ring */}
        <div
          className={`absolute inset-3 rounded-full transition-transform duration-1000 ${
            isPlaying && !shouldReduceMotion ? 'animate-orb-breathe' : ''
          }`}
          style={{
            background: `radial-gradient(circle at 35% 35%, ${outerColor}88, ${innerColor}44)`,
            boxShadow: nightMode
              ? '0 0 40px rgba(99, 102, 241, 0.18)'
              : `0 12px 36px ${innerColor}33`,
          }}
        />

        {/* Core orb */}
        <div
          className="relative flex items-center justify-center w-3/5 h-3/5 rounded-full shadow-inner transition-all duration-700"
          style={{
            background: `linear-gradient(135deg, ${innerColor} 0%, ${outerColor} 100%)`,
          }}
        >
          <span className="text-xs sm:text-sm font-semibold tracking-wide text-white/95 uppercase">
            {label ?? (isPlaying ? (phase === 'inhale' ? 'Breathe In' : 'Breathe Out') : 'Paused')}
          </span>
        </div>
      </div>
    </div>
  );
}
