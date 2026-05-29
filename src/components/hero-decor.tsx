/**
 * Decorative organic background for hero / auth sections.
 * Soft blurred blobs + flowing SVG curves inspired by the HUMA isotype.
 * Pointer-events disabled and aria-hidden — purely visual.
 */
export function HeroDecor({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* Soft pastel blobs */}
      <div
        className="absolute -left-20 top-10 h-[420px] w-[420px] rounded-full opacity-50 blur-3xl"
        style={{ background: "radial-gradient(circle, #8d64c6 0%, transparent 70%)" }}
      />
      <div
        className="absolute right-[-80px] top-32 h-[380px] w-[380px] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, #dbf4d6 0%, transparent 70%)" }}
      />
      <div
        className="absolute left-1/3 -bottom-20 h-[300px] w-[300px] rounded-full opacity-30 blur-3xl"
        style={{ background: "radial-gradient(circle, #6e1b87 0%, transparent 70%)" }}
      />
      <div
        className="absolute right-1/4 bottom-10 h-[260px] w-[260px] rounded-full opacity-30 blur-3xl"
        style={{ background: "radial-gradient(circle, #d4e0cc 0%, transparent 70%)" }}
      />

      {/* Flowing organic curves */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.18]"
        viewBox="0 0 1600 900"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="humaCurveA" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6e1b87" />
            <stop offset="100%" stopColor="#8d64c6" />
          </linearGradient>
          <linearGradient id="humaCurveB" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#dbf4d6" />
            <stop offset="100%" stopColor="#d4e0cc" />
          </linearGradient>
        </defs>
        <path
          d="M-50 480 C 250 300 520 700 820 460 S 1380 220 1700 420"
          fill="none"
          stroke="url(#humaCurveA)"
          strokeWidth="1.5"
        />
        <path
          d="M-50 620 C 320 480 640 820 980 600 S 1420 380 1700 580"
          fill="none"
          stroke="url(#humaCurveB)"
          strokeWidth="1.5"
        />
        <path
          d="M-50 280 C 280 180 560 420 880 260 S 1380 80 1700 240"
          fill="none"
          stroke="url(#humaCurveA)"
          strokeWidth="1"
          opacity="0.6"
        />
      </svg>

      {/* Subtle dotted accents */}
      <div
        className="absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage:
            "radial-gradient(circle, #6e1b87 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />
    </div>
  );
}
