import { CircleHelp } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT, type TranslateVars } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * "?" button that explains where a number comes from. A real button (Tab, Enter / Space opens
 * it, Esc closes and returns the focus); left out of the printed report.
 */
export function InfoHint({
  title,
  textKeys,
  vars,
  className,
}: {
  /** Card title, for the button's accessible name. */
  title: string;
  /** Paragraphs, as i18n keys. */
  textKeys: string[];
  vars?: TranslateVars;
  className?: string;
}) {
  const { t } = useT();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-report-hide
          aria-label={t("analytics.info.button", { title })}
          className={cn(
            "inline-grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden",
            className,
          )}
        >
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-[min(20rem,calc(100vw-1.5rem))] space-y-2 text-sm leading-snug"
      >
        <p className="font-semibold">{t("analytics.info.heading")}</p>
        {textKeys.map((k) => (
          <p key={k} className="text-foreground/80">
            {t(k, vars)}
          </p>
        ))}
      </PopoverContent>
    </Popover>
  );
}
