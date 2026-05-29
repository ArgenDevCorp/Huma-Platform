import { useId } from "react";
import humaIsotype from "@/assets/huma-isotype.png";

type Size = "sm" | "md" | "lg";

const sizes: Record<Size, { img: string; text: string; gap: string }> = {
  sm: { img: "h-11 w-11", text: "text-2xl", gap: "gap-2" },
  md: { img: "h-14 w-14", text: "text-3xl", gap: "gap-2.5" },
  lg: {
    img: "h-20 w-20 sm:h-[88px] sm:w-[88px]",
    text: "text-[2.25rem] sm:text-[2.75rem]",
    gap: "gap-3",
  },
};

/**
 * HUMA wordmark — isotipo + "h" custom-cut + "uma" text.
 * The "h" uses an inline SVG with a mask to carve the brand's
 * signature notch at the bottom-left foot of the left stem.
 */
export function HumaLogo({ size = "lg" }: { size?: Size }) {
  const s = sizes[size];
  return (
    <span className={`inline-flex items-center ${s.gap}`}>
      <img
        src={humaIsotype}
        alt="HUMA"
        className={`${s.img} object-contain drop-shadow-[0_6px_24px_rgba(110,27,135,0.28)]`}
        style={{ mixBlendMode: "multiply" }}
      />
      <span
        className={`inline-flex items-center font-black lowercase leading-none tracking-tight text-[#3b1758] dark:text-[#e9d5ff] ${s.text}`}
      >
        <CustomH className="mr-[0.02em] inline-block" />
        <span>uma</span>
      </span>
    </span>
  );
}

/**
 * Custom "h" glyph — bold lowercase with a notch carved out of the
 * bottom-left foot of the left stem (signature HUMA detail).
 */
function CustomH({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const maskId = `huma-h-${id}`;
  return (
    <svg
      viewBox="0 0 60 80"
      className={className}
      style={{ width: "0.66em", height: "1em" }}
      aria-hidden
    >
      <mask id={maskId}>
        <rect width="60" height="80" fill="white" />
        {/* Notch at the bottom-left foot of the left stem */}
        <rect x="4" y="58" width="11" height="13" rx="2.5" fill="black" />
      </mask>
      <g fill="currentColor" mask={`url(#${maskId})`}>
        {/* Left stem */}
        <rect x="4" y="4" width="14" height="74" rx="3" />
        {/* Arch from left stem to right leg */}
        <path d="M14 32 C 18 16, 36 14, 46 24 L 46 36 C 38 28, 28 30, 26 40 Z" />
        {/* Right leg */}
        <rect x="32" y="30" width="14" height="48" rx="3" />
      </g>
    </svg>
  );
}
