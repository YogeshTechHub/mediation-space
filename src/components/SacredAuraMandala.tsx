interface SacredAuraMandalaProps {
  isPlaying: boolean;
  nightMode: boolean;
  reducedMotion?: boolean;
  accentColor?: string;
}

export function SacredAuraMandala({
  isPlaying,
  nightMode,
  reducedMotion = false,
  accentColor = '#E06B1D',
}: SacredAuraMandalaProps) {
  const animate = isPlaying && !reducedMotion;

  return (
    <div
      className="relative w-36 h-36 sm:w-44 sm:h-44 shrink-0 mx-auto my-2 flex items-center justify-center select-none pointer-events-none"
      aria-hidden="true"
    >
      {/* Outer luminous aura */}
      <div
        className={`absolute inset-1 rounded-full blur-2xl transition-all duration-1000 ${
          animate ? 'scale-110 opacity-75 animate-pulse' : 'scale-95 opacity-35'
        }`}
        style={{
          background: nightMode
            ? 'radial-gradient(circle, rgba(129,140,248,0.45) 0%, rgba(168,85,247,0.18) 55%, transparent 75%)'
            : `radial-gradient(circle, ${accentColor}55 0%, rgba(245,158,11,0.22) 55%, transparent 75%)`,
        }}
      />

      {/* Ripple halo ring */}
      <div
        className={`absolute inset-3 rounded-full border transition-all duration-700 ${
          nightMode ? 'border-indigo-400/25' : 'border-amber-500/25'
        } ${animate ? 'animate-ping opacity-30' : 'opacity-40'}`}
        style={{ animationDuration: '4s' }}
      />

      {/* Rotating 12-petal Sacred Geometry Mandala */}
      <svg
        viewBox="0 0 120 120"
        className={`relative w-32 h-32 sm:w-40 sm:h-40 transition-transform duration-1000 ${
          animate ? 'animate-[spin_36s_linear_infinite]' : ''
        }`}
      >
        <defs>
          <radialGradient id="mandalaCore" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={nightMode ? '#C7D2FE' : '#FDE68A'}
              stopOpacity="0.95"
            />
            <stop
              offset="65%"
              stopColor={nightMode ? '#6366F1' : accentColor}
              stopOpacity="0.75"
            />
            <stop
              offset="100%"
              stopColor={nightMode ? '#312E81' : '#9A3412'}
              stopOpacity="0.15"
            />
          </radialGradient>
        </defs>

        {/* Outer ring */}
        <circle
          cx="60"
          cy="60"
          r="54"
          fill="none"
          stroke={nightMode ? '#818CF8' : accentColor}
          strokeOpacity="0.3"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* 12 Lotus petals */}
        {Array.from({ length: 12 }).map((_, idx) => (
          <ellipse
            key={idx}
            cx="60"
            cy="24"
            rx="7"
            ry="20"
            fill="none"
            stroke={nightMode ? '#A5B4FC' : '#F59E0B'}
            strokeOpacity={animate ? '0.65' : '0.4'}
            strokeWidth="1.2"
            transform={`rotate(${idx * 30} 60 60)`}
          />
        ))}

        {/* Inner 6-point sacred star */}
        <polygon
          points="60,26 89,77 31,77"
          fill="none"
          stroke={nightMode ? '#C7D2FE' : accentColor}
          strokeOpacity="0.45"
          strokeWidth="1.1"
        />
        <polygon
          points="60,94 89,43 31,43"
          fill="none"
          stroke={nightMode ? '#C7D2FE' : accentColor}
          strokeOpacity="0.45"
          strokeWidth="1.1"
        />

        {/* Glowing core */}
        <circle cx="60" cy="60" r="18" fill="url(#mandalaCore)" />
      </svg>

      {/* Center subtle state dot */}
      <div
        className={`absolute w-3 h-3 rounded-full transition-all duration-500 ${
          animate ? 'scale-125 opacity-100' : 'scale-90 opacity-60'
        }`}
        style={{
          backgroundColor: nightMode ? '#E0E7FF' : '#FFFBEB',
          boxShadow: nightMode
            ? '0 0 12px rgba(199,210,254,0.9)'
            : '0 0 12px rgba(254,243,199,0.95)',
        }}
      />
    </div>
  );
}
