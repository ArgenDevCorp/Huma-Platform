import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Tone = "go" | "stop" | "neutral";

/** color sólo en el círculo del icono; el resto del botón queda neutro */
const DOT: Record<Tone, string> = {
  go: "bg-emerald-500",
  stop: "bg-rose-500",
  neutral: "bg-primary",
};

/** Botón de acción compacto y muy sutil: texto neutro + punto/círculo de color. Sin tooltips ni avisos. */
export function ActionButton({
  icon: Icon,
  label,
  tone = "neutral",
  onClick,
  compact = false,
  subtle = false,
  className,
}: {
  icon: LucideIcon;
  label: string;
  tone?: Tone;
  onClick?: () => void;
  /** oculta el texto en pantallas chicas y deja sólo el icono */
  compact?: boolean;
  /** mantenido por compatibilidad de API; el estilo ya es sutil por defecto */
  subtle?: boolean;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "inline-flex flex-row flex-nowrap items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium text-foreground/70 transition-colors duration-150",
        "hover:bg-muted/60 hover:text-foreground",
        "active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className={cn("whitespace-nowrap", compact && "hidden xl:inline")}>{label}</span>
    </Button>
  );
}
