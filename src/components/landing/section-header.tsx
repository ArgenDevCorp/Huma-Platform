import type { ReactNode } from "react";
import { HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";

/**
 * Encabezado común de las secciones del medio de la landing (Producto, Precios, Quiénes somos):
 * etiqueta lima, título en Bricolage con un único subrayado fino y bajada. Así todas se leen
 * como parte de la misma página.
 */
export function SectionHeader({ tag, before, highlight, after, children, className }: {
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
      <span className="inline-block bg-lima px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-ciruela">{tag}</span>
      <h2 className="mt-5 text-4xl leading-[1.08] sm:text-5xl">
        {before}
        <span className="relative inline-block">
          {highlight}
          <HandUnderline className="absolute -bottom-2 left-0 h-3 w-full text-rosa" width={2.5} />
        </span>
        {after}
      </h2>
      {children && <div className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  );
}

/** Tarjeta común: blanca, esquinas rectas y borde fino ciruela. */
export const CARD = "border border-ciruela/15 bg-white dark:bg-card";
/** Fondo y espaciado común de las secciones del medio. */
export const MIDDLE_SECTION = "relative border-t border-ciruela/10 bg-white py-20 text-ciruela dark:bg-[#2D1338] dark:text-crema";
