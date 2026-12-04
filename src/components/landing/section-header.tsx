import type { ReactNode } from "react";
import { HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";

/**
 * Shared header for the middle sections of the landing (Product, Pricing, About us):
 * lime label, Bricolage title with a single thin underline, and a subtitle. That way they all read
 * as part of the same page.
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
  /** The word or phrase that gets the pink underline (only one per section). */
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
 * "Sticker" button like in the manual's applications: slightly tilted, uppercase and with
 * the little arrow. On hover it straightens and lifts off the background.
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

/** Shared card: white, square corners and thin plum border. */
export const CARD = "border border-ciruela/15 bg-white dark:bg-card";
/**
 * Shared background for the middle sections: cream with a very soft gradient from the palette
 * (pink, lime and light blue), so it feels like the same landing as the hero.
 */
export const MIDDLE_SECTION = "huma-soft-bg relative py-20 text-ciruela dark:text-crema";
