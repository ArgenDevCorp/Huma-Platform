import { cn } from "@/lib/utils";
import { HumaIsotype } from "@/components/huma-logo";

/**
 * Recursos gráficos del brief de marca (pág. 6): trazos a mano alzada como acento,
 * "uno por pieza, nunca protagonista", y el patrón con el isotipo.
 */

/** Subrayado a mano: va absoluto debajo de la palabra que acompaña. */
export function HandUnderline({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 24" preserveAspectRatio="none" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M4 15C46 8 112 6 214 9" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
      <path d="M12 21C70 15 132 14 196 16" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** Círculo a mano que rodea una palabra. */
export function HandCircle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M150 10C105 2 30 8 12 32C-4 56 60 74 118 72C170 70 198 54 192 34C186 16 140 6 96 9" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** Signo "+" a mano: trazos apenas torcidos, como marcador. */
export function HandPlus({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M31 6C29 22 30 38 28 54" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
      <path d="M6 31C22 28 39 30 54 27" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
    </svg>
  );
}

/** Flecha a mano. */
export function HandArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 50" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M6 42C20 18 48 8 88 16" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      <path d="M74 6L90 16L76 28" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Chispa: estrella de cuatro puntas, lima con contorno ciruela. */
export function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cn("pointer-events-none", className)}>
      <path d="M24 3C26 16 32 22 45 24C32 26 26 32 24 45C22 32 16 26 3 24C16 22 22 16 24 3Z" fill="#D7F54A" stroke="#3A1747" strokeWidth="3.5" strokeLinejoin="round" />
    </svg>
  );
}

/** Tira del patrón de marca: isotipos alternando trazos ciruela y lima. */
export function BrandPatternRow({ count = 10, className }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-wrap items-center gap-2", className)}>
      {Array.from({ length: count }, (_, i) => (
        <HumaIsotype key={i} variant={i % 2 ? "rosa" : "patron"} className="h-9 w-9" />
      ))}
    </div>
  );
}
