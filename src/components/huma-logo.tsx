import { cn } from "@/lib/utils";

/**
 * Identidad HUMA según el brief de marca (octubre 2026).
 * Isotipo "H Unión": dos trazos de 38 × 128 (radio 19) separados por 32 y una onda
 * de grosor 14 hecha a mano, en una retícula de 160 × 160. Coordenadas tomadas del PDF.
 */
const WAVE = "M14 88C34 60 58 106 80 80C100 56 124 66 148 76";

type IsoVariant = "auto" | "principal" | "negativo" | "rosa" | "patron" | "mono-ciruela" | "mono-crema";

// Combinaciones aprobadas (brief, pág. 4): trazos / onda.
const VARIANTS: Record<Exclude<IsoVariant, "auto">, { bars: string; wave: string }> = {
  principal: { bars: "fill-ciruela", wave: "stroke-rosa" },        // sobre lima, crema o blanco
  negativo: { bars: "fill-lima", wave: "stroke-rosa" },            // sobre ciruela
  rosa: { bars: "fill-ciruela", wave: "stroke-lima" },             // sobre rosa
  patron: { bars: "fill-lima", wave: "stroke-ciruela" },           // alterna con "rosa" en el patrón
  "mono-ciruela": { bars: "fill-ciruela", wave: "stroke-ciruela" },
  "mono-crema": { bars: "fill-crema", wave: "stroke-crema" },
};

export function HumaIsotype({ variant = "auto", className, title }: { variant?: IsoVariant; className?: string; title?: string }) {
  const v = variant === "auto"
    ? { bars: "fill-ciruela dark:fill-lima", wave: "stroke-rosa" }
    : VARIANTS[variant];
  return (
    <svg viewBox="0 0 160 160" className={cn("shrink-0", className)} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <rect x="26" y="16" width="38" height="128" rx="19" className={v.bars} />
      <rect x="96" y="16" width="38" height="128" rx="19" className={v.bars} />
      <path d={WAVE} fill="none" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" className={v.wave} />
    </svg>
  );
}

type Size = "sm" | "md" | "lg";

// Proporción de la versión horizontal del brief (pág. 9): la palabra mide ~0,8 de la H.
const sizes: Record<Size, { iso: string; text: string; gap: string }> = {
  sm: { iso: "h-9 w-9 -mx-1", text: "text-[1.65rem]", gap: "gap-1.5" },
  md: { iso: "h-12 w-12 -mx-1.5", text: "text-[2.2rem]", gap: "gap-2" },
  lg: { iso: "h-14 w-14 -mx-1.5 sm:h-[72px] sm:w-[72px] sm:-mx-2", text: "text-[2.6rem] sm:text-[3.3rem]", gap: "gap-2.5" },
};

/** Logo HUMA: H Unión + «huma» en Bricolage Grotesque ExtraBold, minúscula. */
export function HumaLogo({ size = "lg", tone = "auto", className }: { size?: Size; tone?: "auto" | "light" | "dark"; className?: string }) {
  const s = sizes[size];
  const iso: IsoVariant = tone === "dark" ? "negativo" : tone === "light" ? "principal" : "auto";
  const text = tone === "dark" ? "text-crema" : tone === "light" ? "text-ciruela" : "text-ciruela dark:text-crema";
  return (
    <span className={cn("inline-flex items-center", s.gap, className)} aria-label="huma" role="img">
      <HumaIsotype variant={iso} className={s.iso} />
      <span aria-hidden className={cn("font-display font-extrabold lowercase leading-none tracking-[-0.045em]", s.text, text)}>
        huma
      </span>
    </span>
  );
}
