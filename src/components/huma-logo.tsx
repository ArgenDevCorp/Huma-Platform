import { cn } from "@/lib/utils";

/**
 * Identidad HUMA según el manual de marca final (noviembre 2026, pág. 13-14).
 * La H: dos trazos verticales apenas entallados y una onda hecha a mano que pasa por
 * delante del primer trazo y por detrás del segundo. Coordenadas tomadas del manual.
 */
const BAR_LEFT = "M228 102H363Q356 300 363 498H228Q235 300 228 102Z";
const BAR_RIGHT = "M478 102H612Q604 300 612 498H478Q486 300 478 102Z";
const WAVE =
  "M145 347C190 300 215 280 245 284C290 290 320 340 372 338C420 336 460 260 520 232C570 210 630 240 671 315";
const VIEWBOX = "115 102 590 396";

type IsoVariant =
  | "auto"
  | "principal"
  | "negativo"
  | "rosa"
  | "patron"
  | "mono-ciruela"
  | "mono-crema";

// Combinaciones del manual (pág. 35): trazos / onda.
const VARIANTS: Record<Exclude<IsoVariant, "auto">, { bars: string; wave: string }> = {
  principal: { bars: "fill-ciruela", wave: "stroke-rosa" }, // sobre lima, crema o blanco
  negativo: { bars: "fill-lima", wave: "stroke-rosa" }, // sobre ciruela
  rosa: { bars: "fill-ciruela", wave: "stroke-lima" }, // sobre rosa
  patron: { bars: "fill-ciruela", wave: "stroke-rosa" },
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

/** La H sola (variable 01 del manual): ícono, favicon, patrón y avatar de la app. */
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
 * Logo principal «Huma.»: la H del isotipo + «uma» en Bricolage Grotesque ExtraBold y el
 * punto final en rosa (o lima sobre rosa). Todo escala con el tamaño de letra.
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
      {/* La H mide lo mismo que la altura de las mayúsculas; la onda sobresale a los lados. */}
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
