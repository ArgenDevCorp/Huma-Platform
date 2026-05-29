import humaIsotype from "@/assets/huma-isotype.png";

type Size = "sm" | "md" | "lg";

const sizes: Record<Size, { img: string; text: string; gap: string }> = {
  sm: { img: "h-9 w-9", text: "text-2xl", gap: "gap-2" },
  md: { img: "h-12 w-12", text: "text-3xl", gap: "gap-2.5" },
  lg: { img: "h-16 w-16 sm:h-[72px] sm:w-[72px]", text: "text-4xl sm:text-[2.75rem]", gap: "gap-3" },
};

/**
 * HUMA wordmark — isotipo + "h" custom-cut + "uma" text.
 * The "h" uses an inline SVG to recreate the original cut/loop on top
 * of the ascender (open arch detail from the brand reference).
 */
export function HumaLogo({ size = "lg" }: { size?: Size }) {
  const s = sizes[size];
  return (
    <span className={`inline-flex items-center ${s.gap}`}>
      <img
        src={humaIsotype}
        alt="HUMA"
        className={`${s.img} object-contain drop-shadow-[0_4px_20px_rgba(110,27,135,0.25)]`}
        style={{ mixBlendMode: "multiply" }}
      />
      <span
        className={`inline-flex items-end font-black lowercase leading-none tracking-tight text-[#3b1758] dark:text-[#e9d5ff] ${s.text}`}
      >
        <CustomH className="mr-[0.04em] inline-block" />
        <span>uma</span>
      </span>
    </span>
  );
}

/**
 * Custom "h" glyph — bold lowercase with an open cut at the top
 * of the ascender, matching the HUMA brand reference.
 * Sized to current font size via `1em` width/height.
 */
function CustomH({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 60 80"
      className={className}
      style={{ width: "0.7em", height: "1em" }}
      fill="currentColor"
      aria-hidden
    >
      {/* Left ascender — full height with rounded bottom */}
      <path d="M4 6 H18 V74 a4 4 0 0 1 -4 4 H8 a4 4 0 0 1 -4 -4 Z" />
      {/* Top open arch — the signature "cut" detail */}
      <path
        d="M18 30 c4 -14 22 -16 30 -6"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
        strokeLinecap="round"
      />
      {/* Right leg */}
      <path d="M42 36 H56 V74 a4 4 0 0 1 -4 4 H46 a4 4 0 0 1 -4 -4 Z" />
    </svg>
  );
}
