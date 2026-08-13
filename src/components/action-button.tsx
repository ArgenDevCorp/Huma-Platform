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

/** Botón de acción compacto, redondeado, con icono, semáforo y tooltip. */
export function ActionButton({
  icon: Icon, label, tone = "neutral", onClick, compact = false, className,
}: {
  icon: LucideIcon;
  label: string;
  tone?: Tone;
  onClick?: () => void;
  /** oculta el texto en pantallas chicas y deja sólo el icono */
  compact?: boolean;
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
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset",
            "transition-all duration-150 hover:shadow-sm active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2",
            TONES[tone],
            className,
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", DOTS[tone])} />
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className={cn("whitespace-nowrap", compact && "hidden xl:inline")}>{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
