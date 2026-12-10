import { Check } from "lucide-react";
import { translate } from "@/lib/i18n";
import type { ApplyLocale } from "./apply-model";

/**
 * The whole path of a public application (P0.9): 1 Postulación, 2 Confirmá tu correo, 3 Listo.
 * Only an indicator, not a wizard: it makes the double opt-in read as a step, not an error.
 */
export function ApplySteps({ current, locale }: { current: 1 | 2 | 3; locale: ApplyLocale }) {
  const tr = (key: string) => translate(`atsUi.careers.${key}`, undefined, locale);
  const steps = [tr("step1"), tr("step2"), tr("step3")];
  return (
    <ol aria-label={tr("stepsLabel")} className="flex items-start gap-2 text-xs sm:text-sm">
      {steps.map((label, index) => {
        const step = index + 1;
        const done = step < current || current === 3;
        const active = step === current;
        return (
          <li
            key={label}
            aria-current={active ? "step" : undefined}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
          >
            <span className="flex w-full items-center">
              <span
                aria-hidden="true"
                className={`h-px flex-1 ${index === 0 ? "bg-transparent" : step <= current ? "bg-primary" : "bg-border"}`}
              />
              <span
                aria-hidden="true"
                className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : active
                      ? "border-primary bg-card text-primary ring-4 ring-primary/15"
                      : "border-border bg-card text-muted-foreground"
                }`}
              >
                {done ? <Check className="size-3.5" /> : step}
              </span>
              <span
                aria-hidden="true"
                className={`h-px flex-1 ${index === steps.length - 1 ? "bg-transparent" : step < current ? "bg-primary" : "bg-border"}`}
              />
            </span>
            <span className={active ? "font-semibold text-foreground" : "text-muted-foreground"}>
              {label}
              <span className="sr-only">
                {done ? `, ${tr("stepDone")}` : active ? `, ${tr("stepCurrent")}` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
