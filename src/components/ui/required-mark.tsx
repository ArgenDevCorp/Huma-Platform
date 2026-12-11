/**
 * Required-field marker shared by every form: a visible "*" (hidden from screen readers) plus an
 * "obligatorio" text for them. `Label` and `FormLabel` render it with `required`; custom labels
 * (a <span> or <label> of their own) render <RequiredMark /> directly. Forms with several required
 * fields show <RequiredLegend /> once ("* obligatorio").
 */
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function RequiredMark({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <>
      <span aria-hidden="true" className={cn("ml-0.5 text-destructive", className)}>
        *
      </span>
      <span className="sr-only"> ({t("forms.required")})</span>
    </>
  );
}

export function RequiredLegend({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <span aria-hidden="true" className="text-destructive">
        *
      </span>{" "}
      {t("forms.required")}
    </p>
  );
}
