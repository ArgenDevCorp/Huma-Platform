import { cn } from "@/lib/utils";

/**
 * HUMA identity according to the final brand manual (November 2026, p. 13-14).
 * The H: two slightly tapered vertical strokes and a hand-drawn wave that passes in
 * front of the first stroke and behind the second. Coordinates taken from the manual.
 */
const BAR_LEFT = "M228 102H363Q356 300 363 498H228Q235 300 228 102Z";
const BAR_RIGHT = "M478 102H612Q604 300 612 498H478Q486 300 478 102Z";
const WAVE =
  "M145 347C190 300 215 280 245 284C290 290 320 340 372 338C420 336 460 260 520 232C570 210 630 240 671 315";
const VIEWBOX = "115 102 590 396";

type IsoVariant =
  | "auto"
  | "primary"
  | "negative"
  | "rosa"
  | "pattern"
  | "mono-ciruela"
  | "mono-crema";

// Combinations from the manual (p. 35): strokes / wave.
const VARIANTS: Record<Exclude<IsoVariant, "auto">, { bars: string; wave: string }> = {
  primary: { bars: "fill-ciruela", wave: "stroke-rosa" }, // on lime, cream or white
  negative: { bars: "fill-lima", wave: "stroke-rosa" }, // on plum
  rosa: { bars: "fill-ciruela", wave: "stroke-lima" }, // on pink
  pattern: { bars: "fill-ciruela", wave: "stroke-rosa" },
  "mono-ciruela": { bars: "fill-ciruela", wave: "stroke-ciruela" },
  "mono-crema": { bars: "fill-crema", wave: "stroke-crema" },
};

function HShape({ bars, wave }: { bars: string; wave: string }) {
  return (
    <>
      <path d={BAR_LEFT} className={bars} />
      <path
        d={WAVE}
        fill="none"
        strokeWidth="72"
        strokeLinecap="butt"
        strokeLinejoin="round"
        className={wave}
      />
      <path d={BAR_RIGHT} className={bars} />
    </>
  );
}

/** The H alone (variant 01 of the manual): icon, favicon, pattern and app avatar. */
export function HumaIsotype({
  variant = "auto",
  className,
  title,
}: {
  variant?: IsoVariant;
  className?: string;
  title?: string;
}) {
  const v =
    variant === "auto"
      ? { bars: "fill-ciruela dark:fill-lima", wave: "stroke-rosa" }
      : VARIANTS[variant];
  return (
    <svg
      viewBox={VIEWBOX}
      preserveAspectRatio="xMidYMid meet"
      className={cn("shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <HShape {...v} />
    </svg>
  );
}

type Size = "sm" | "md" | "lg";
const sizes: Record<Size, string> = {
  sm: "text-[1.7rem]",
  md: "text-[2.1rem]",
  lg: "text-[2.8rem] sm:text-[3.6rem]",
};

/**
 * Main «Huma.» logo: the isotype H + «uma» in Bricolage Grotesque ExtraBold and the
 * final dot in pink (or lime on pink). Everything scales with the font size.
 */
export function HumaLogo({
  size = "lg",
  tone = "auto",
  className,
}: {
  size?: Size;
  tone?: "auto" | "light" | "dark" | "rosa";
  className?: string;
}) {
  const c =
    tone === "dark"
      ? { bars: "fill-lima", wave: "stroke-rosa", text: "text-lima", dot: "bg-rosa" }
      : tone === "rosa"
        ? { bars: "fill-ciruela", wave: "stroke-lima", text: "text-ciruela", dot: "bg-lima" }
        : tone === "light"
          ? { bars: "fill-ciruela", wave: "stroke-rosa", text: "text-ciruela", dot: "bg-rosa" }
          : {
              bars: "fill-ciruela dark:fill-lima",
              wave: "stroke-rosa",
              text: "text-ciruela dark:text-lima",
              dot: "bg-rosa",
            };
  return (
    <span
      className={cn(
        "inline-flex items-baseline font-display font-extrabold leading-none tracking-[-0.04em]",
        sizes[size],
        className,
      )}
      aria-label="Huma"
      role="img"
    >
      {/* The H is as tall as the cap height; the wave sticks out on the sides. */}
      <svg
        viewBox={VIEWBOX}
        aria-hidden
        className="relative -ml-[0.12em] h-[0.74em] w-[1.1em] shrink-0 overflow-visible"
      >
        <HShape bars={c.bars} wave={c.wave} />
      </svg>
      <span aria-hidden className={cn("-ml-[0.1em]", c.text)}>
        uma
      </span>
      <span aria-hidden className={cn("ml-[0.05em] inline-block h-[0.075em] w-[0.15em]", c.dot)} />
    </span>
  );
}
