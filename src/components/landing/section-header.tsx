import type { ReactNode } from "react";
import { HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";

/**
 * Encabezado común de las secciones del medio de la landing (Producto, Precios, Quiénes somos):
 * etiqueta lima, título en Bricolage con un único subrayado fino y bajada. Así todas se leen
 * como parte de la misma página.
 */
export function SectionHeader({
  tag,
  before,
  highlight,
  after,
  children,
  className,
}: {
  tag: string;
  before?: ReactNode;
  /** La palabra o frase que lleva el subrayado rosa (uno solo por sección). */
  highlight: string;
  after?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-3xl text-center", className)}>
      <span className="inline-block bg-lima px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-ciruela">
        {tag}
      </span>
      <h2 className="mt-5 text-4xl leading-[1.08] sm:text-5xl">
        {before}
        <span className="relative inline-block">
          {highlight}
          <HandUnderline className="absolute -bottom-2 left-0 h-3 w-full text-rosa" width={2.5} />
        </span>
        {after}
      </h2>
      {children && (
        <div className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * Botón "sticker" como en las aplicaciones del manual: levemente torcido, en mayúsculas y con
 * la flechita. Al pasar se endereza y se despega del fondo.
 */
export function StickerButton({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group inline-flex shrink-0 rotate-[3deg] items-center gap-3 bg-lima px-6 py-3.5 text-sm font-bold uppercase tracking-[0.12em] text-ciruela shadow-[4px_4px_0_0_#FF9EC7] transition-all duration-200 hover:-translate-y-0.5 hover:rotate-0 hover:shadow-[6px_6px_0_0_#FF9EC7] active:translate-y-0 active:shadow-[2px_2px_0_0_#FF9EC7]",
        className,
      )}
    >
      {children}
      <svg
        viewBox="0 0 10 12"
        aria-hidden
        className="h-3 w-2.5 transition-transform duration-200 group-hover:translate-x-1"
      >
        <path
          d="M1 1.5C1 .7 1.9.2 2.6.7l6 4.5c.6.4.6 1.2 0 1.6l-6 4.5C1.9 11.8 1 11.3 1 10.5z"
          fill="currentColor"
        />
      </svg>
    </button>
  );
}

/** Tarjeta común: blanca, esquinas rectas y borde fino ciruela. */
export const CARD = "border border-ciruela/15 bg-white dark:bg-card";
/**
 * Fondo común de las secciones del medio: crema con un degradé muy esfumado de la paleta
 * (rosa, lima y celeste), para que se sienta la misma landing que el inicio.
 */
export const MIDDLE_SECTION = "huma-soft-bg relative py-20 text-ciruela dark:text-crema";
