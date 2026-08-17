import type { LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Tone = "go" | "stop" | "neutral";

const TONES: Record<Tone, string> = {
  go: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 hover:bg-emerald-500/20 dark:text-emerald-300",
  stop: "bg-rose-500/12 text-rose-700 ring-rose-500/25 hover:bg-rose-500/20 dark:text-rose-300",
  neutral: "bg-primary/10 text-primary ring-primary/25 hover:bg-primary/20",
};

const DOTS: Record<Tone, string> = {
  go: "bg-emerald-500",
  stop: "bg-rose-500",
  neutral: "bg-primary",
};

/** color sólo en el círculo del icono; el resto del botón queda neutro */
const CHIP: Record<Tone, string> = {
  go: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  stop: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
  neutral: "bg-primary/15 text-primary",
};

/** Botón de acción compacto, redondeado, con icono, semáforo y tooltip. */
export function ActionButton({
  icon: Icon, label, tone = "neutral", onClick, compact = false, subtle = false, className,
}: {
  icon: LucideIcon;
  label: string;
  tone?: Tone;
  onClick?: () => void;
  /** oculta el texto en pantallas chicas y deja sólo el icono */
  compact?: boolean;
  /** estética minimalista: fondo neutro y color sólo en el círculo del icono */
  subtle?: boolean;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className={cn(
            "inline-flex items-center rounded-full text-xs font-semibold transition-all duration-150",
            "active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2",
            subtle
              ? "gap-2 border border-border bg-transparent py-1 pl-1 pr-3 text-foreground/80 hover:border-foreground/25 hover:bg-muted/60"
              : cn("gap-1.5 px-3 py-1.5 ring-1 ring-inset hover:shadow-sm", TONES[tone]),
            className,
          )}
        >
          {subtle ? (
            <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", CHIP[tone])}>
              <Icon className="h-3.5 w-3.5" />
            </span>
          ) : (
            <>
              <span className={cn("h-1.5 w-1.5 rounded-full", DOTS[tone])} />
              <Icon className="h-3.5 w-3.5 shrink-0" />
            </>
          )}
          <span className={cn("whitespace-nowrap", compact && "hidden xl:inline")}>{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
