/** Small helpers shared by the absences screens, the Calendar source and the Inicio panel. */
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { SEEDED_TYPE_KEYS, type AbsenceType } from "@/lib/absences/types";
import { absenceDays } from "@/lib/absences/vacation-balance";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Seeded types are labeled by i18n; custom types keep their stored name. */
export function absenceTypeLabel(
  t: T,
  type: Pick<AbsenceType, "key" | "name"> | null | undefined,
): string {
  if (!type) return t("absences.absent");
  if (type.key && (SEEDED_TYPE_KEYS as readonly string[]).includes(type.key)) {
    return t(`absences.typeKeys.${type.key}`);
  }
  return type.name;
}

/** "7 dic" or "7–11 dic 2026" style range in the UI language (dates are plain ISO days). */
export function formatDateRange(startOn: string, endOn: string, lang: string): string {
  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const a = fmt.format(new Date(`${startOn}T12:00:00Z`));
  if (startOn === endOn) return a;
  return `${a} – ${fmt.format(new Date(`${endOn}T12:00:00Z`))}`;
}

export function formatDay(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

/** Day amounts (half days allowed) in the UI language: "1,5" in es, "1.5" in en. */
export function formatDays(n: number, lang: string, signed = false): string {
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "es-AR", {
    maximumFractionDigits: 1,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(n);
}

export function dayCount(a: {
  startOn: string;
  endOn: string;
  halfDay: AbsenceType["key"] | string;
}) {
  return absenceDays({
    startOn: a.startOn,
    endOn: a.endOn,
    halfDay:
      a.halfDay === "start" || a.halfDay === "end" || a.halfDay === "both" ? a.halfDay : "none",
  });
}

export function TypeDot({ color, className }: { color: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color ?? "#94a3b8" }}
    />
  );
}

/** Native select with the input look (keyboard and screen-reader friendly). */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
