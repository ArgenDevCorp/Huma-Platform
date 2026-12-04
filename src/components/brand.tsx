import { cn } from "@/lib/utils";
import { HumaIsotype } from "@/components/huma-logo";

/**
 * Recursos gráficos del manual de marca (pág. 26-27): trazos finos a mano alzada para
 * resaltar palabras clave (subrayados y óvalos) y el patrón con la H.
 * Los trazos mantienen su grosor fino aunque se estiren (non-scaling-stroke).
 */
const THIN = {
  pathLength: 1,
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

/** Subrayado a mano: va absoluto debajo de la palabra que acompaña. Trazo fino, con un leve doble final. */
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

/** Óvalo a mano que rodea una palabra o frase, abierto y cruzado al final como en el manual. */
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
 * Tilde a mano (manual, pág. 36): un trazo rosa que entra en el casillero y se escapa por arriba.
 * Va absoluto sobre un cuadrado; `className` define tamaño y color.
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

/** Flecha a mano, de trazo fino. */
export function HandArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 50" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M6 42C20 18 48 8 88 16" strokeWidth={2.5} {...THIN} />
      <path d="M74 6L90 16L76 28" strokeWidth={2.5} {...THIN} />
    </svg>
  );
}

/** Puntero lima con borde ciruela (el cursor que acompaña los títulos en el manual, pág. 34). */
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

/** Chispa: estrella de cuatro puntas, lima con contorno ciruela. */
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

/** Tira del patrón de marca: la H repetida, alternando onda rosa y lima. */
export function BrandPatternRow({ count = 10, className }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-wrap items-center gap-2", className)}>
      {Array.from({ length: count }, (_, i) => (
        <HumaIsotype key={i} variant={i % 2 ? "rosa" : "patron"} className="h-9 w-9" />
      ))}
    </div>
  );
}
