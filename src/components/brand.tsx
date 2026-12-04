import { cn } from "@/lib/utils";
import { HumaIsotype } from "@/components/huma-logo";

/**
 * Graphic resources from the brand manual (p. 26-27): thin hand-drawn strokes to
 * highlight key words (underlines and ovals) and the H pattern.
 * Strokes keep their thin width even when stretched (non-scaling-stroke).
 */
const THIN = {
  pathLength: 1,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

/** Hand-drawn underline: positioned absolutely below the word it goes with. Thin stroke, with a slight double ending. */
export function HandUnderline({ className, width = 2.5 }: { className?: string; width?: number }) {
  return (
    <svg
      viewBox="0 0 220 20"
      preserveAspectRatio="none"
      aria-hidden
      className={cn("pointer-events-none overflow-visible", className)}
    >
      <path d="M3 12C60 6 140 5 214 9C190 10 168 12 150 15" strokeWidth={width} {...THIN} />
    </svg>
  );
}

/** Hand-drawn oval around a word or phrase, open and crossed at the end like in the manual. */
export function HandCircle({ className, width = 2.5 }: { className?: string; width?: number }) {
  return (
    <svg
      viewBox="0 0 200 80"
      preserveAspectRatio="none"
      aria-hidden
      className={cn("pointer-events-none overflow-visible", className)}
    >
      <path
        d="M38 14C80 4 150 6 184 22C204 34 196 56 160 66C112 78 44 76 16 60C-4 48 6 26 40 16C70 8 112 8 140 12"
        strokeWidth={width}
        {...THIN}
      />
    </svg>
  );
}

/** Signo "+" a mano: trazos apenas torcidos, como marcador. */
/**
 * Hand-drawn check mark (manual, p. 36): a pink stroke that enters the box and escapes over the top.
 * Positioned absolutely over a square; `className` sets size and color.
 */
export function HandTick({ className, width = 2.2 }: { className?: string; width?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("pointer-events-none overflow-visible", className)}
    >
      <path d="M3 13.5C5 15 6.6 17 7.8 19.5C11 12.5 15.5 6 23 -1" strokeWidth={width} {...THIN} />
    </svg>
  );
}

export function HandPlus({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M31 6C29 22 30 38 28 54" strokeWidth={3} {...THIN} />
      <path d="M6 31C22 28 39 30 54 27" strokeWidth={3} {...THIN} />
    </svg>
  );
}

/** Hand-drawn arrow, thin stroke. */
export function HandArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 50" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M6 42C20 18 48 8 88 16" strokeWidth={2.5} {...THIN} />
      <path d="M74 6L90 16L76 28" strokeWidth={2.5} {...THIN} />
    </svg>
  );
}

/** Lime pointer with plum border (the cursor that accompanies titles in the manual, p. 34). */
export function BrandPointer({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("pointer-events-none", className)}>
      <path
        d="M36 6L4 18L17 22L21 36Z"
        fill="#E8FD65"
        stroke="#3A1747"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Sparkle: four-pointed star, lime with plum outline. */
export function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cn("pointer-events-none", className)}>
      <path
        d="M24 3C26 16 32 22 45 24C32 26 26 32 24 45C22 32 16 26 3 24C16 22 22 16 24 3Z"
        fill="#E8FD65"
        stroke="#3A1747"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Brand pattern strip: the H repeated, alternating pink and lime wave. */
export function BrandPatternRow({ count = 10, className }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-wrap items-center gap-2", className)}>
      {Array.from({ length: count }, (_, i) => (
        <HumaIsotype key={i} variant={i % 2 ? "rosa" : "pattern"} className="h-9 w-9" />
      ))}
    </div>
  );
}
