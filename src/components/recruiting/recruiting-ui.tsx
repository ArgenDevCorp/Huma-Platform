/**
 * Shared building blocks of the ATS screens, so every page follows HUMA's design language
 * (people list, record, onboarding): PageTitle header, status badges, empty states,
 * "Label: value" filters, initials avatars and relative dates.
 */
import type { ReactNode, Ref } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft, Search, type LucideIcon } from "lucide-react";
import { PageTitle } from "@/components/page-title";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { translate, useT, type Lang } from "@/lib/i18n";
import { calendarDayDiff } from "@/lib/recruiting/calendar-days";
import { cn } from "@/lib/utils";

/** "← Volver a …" link, as in the person header. */
export function BackLink({ children, ...link }: LinkProps & { children: ReactNode }) {
  return (
    <Link
      {...link}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {children}
    </Link>
  );
}

/** Page header: back link, PageTitle, subtitle, badges and actions on the right. */
export function RecruitingPageHeader({
  title,
  subtitle,
  back,
  badges,
  actions,
  headingId,
  headingRef,
  size,
}: {
  title: string;
  subtitle?: ReactNode;
  back?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
  headingId?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  size?: "lg" | "md";
}) {
  return (
    <div className="space-y-3">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-full space-y-2">
          <PageTitle
            id={headingId}
            headingRef={headingRef}
            focusable={Boolean(headingRef)}
            size={size}
            preserveCase={size === "md"}
          >
            {title}
          </PageTitle>
          {subtitle && <div className="pt-1 text-sm text-muted-foreground">{subtitle}</div>}
          {badges && <div className="flex flex-wrap items-center gap-2">{badges}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

const TONES = {
  neutral: "border-transparent bg-muted text-muted-foreground",
  success: "border-transparent bg-emerald-100 text-emerald-800",
  warning: "border-transparent bg-amber-100 text-amber-900",
  dark: "border-transparent bg-zinc-700 text-white",
  danger: "border-transparent bg-red-50 text-red-700",
  info: "border-transparent bg-celeste/50 text-ciruela",
  brand: "border-transparent bg-lima text-ciruela",
} as const;
export type Tone = keyof typeof TONES;

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("whitespace-nowrap font-medium", TONES[tone], className)}
    >
      {children}
    </Badge>
  );
}

type JobStatus = "draft" | "open" | "paused" | "closed" | "archived";
const JOB_TONE: Record<JobStatus, Tone> = {
  draft: "neutral",
  open: "success",
  paused: "warning",
  closed: "dark",
  archived: "dark",
};
/** Vacancy status: draft grey, open green, paused amber, closed dark grey. */
export function JobStatusBadge({ status, label }: { status: JobStatus; label: string }) {
  return <ToneBadge tone={JOB_TONE[status]}>{label}</ToneBadge>;
}

type ApplicationStatus = "active" | "rejected" | "hired";
const APPLICATION_TONE: Record<ApplicationStatus, Tone> = {
  active: "info",
  rejected: "danger",
  hired: "success",
};
export function ApplicationStatusBadge({
  status,
  label,
}: {
  status: ApplicationStatus;
  label: string;
}) {
  return <ToneBadge tone={APPLICATION_TONE[status]}>{label}</ToneBadge>;
}

/** Badge of the stage an application is in, coloured by the application's status. */
export function StageBadge({ status, name }: { status: ApplicationStatus; name: string }) {
  return (
    <ToneBadge tone={status === "active" ? "info" : APPLICATION_TONE[status]}>{name}</ToneBadge>
  );
}

/** Icon, title, text and main action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  role = "status",
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  role?: "status" | "alert";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="grid h-12 w-12 place-items-center rounded-full bg-lima/60 text-ciruela">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="font-semibold">{title}</p>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {action && <div className="flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase() || "?";
}

/** Initials avatar, same look as the account avatar in the sidebar. */
export function InitialsAvatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-rosa font-semibold text-ciruela",
        size === "sm"
          ? "h-7 w-7 text-[11px]"
          : size === "lg"
            ? "h-12 w-12 text-base"
            : "h-9 w-9 text-xs",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Avatar and name on one line. */
export function PersonName({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <InitialsAvatar name={name} size={size} />
      <span className="min-w-0 truncate" title={name}>
        {name}
      </span>
    </span>
  );
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "hace 2 h" / "en 3 días". */
export function relativeTime(iso: string, lang: Lang, now = Date.now()) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  if (!Number.isFinite(seconds)) return "—";
  const format = new Intl.RelativeTimeFormat(lang === "en" ? "en" : "es-AR", {
    numeric: "auto",
    style: "short",
  });
  // Days by calendar: "ayer" is the previous calendar day, not 24 to 48 hours ago.
  if (Math.abs(seconds) >= 24 * 3600 && Math.abs(seconds) < 7 * 24 * 3600) {
    return format.format(calendarDayDiff(new Date(now), new Date(iso)), "day");
  }
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return format.format(Math.trunc(seconds / size), unit);
  }
  return translate("atsUi.common.justNow", undefined, lang);
}

/** Relative date with the full date in a tooltip. */
export function RelativeTime({ iso, timeZone }: { iso: string; timeZone?: string }) {
  const { lang } = useT();
  let full: string;
  try {
    full = new Intl.DateTimeFormat(lang === "en" ? "en" : "es-AR", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone,
    }).format(new Date(iso));
  } catch {
    full = new Date(iso).toLocaleString();
  }
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <time dateTime={iso} className="whitespace-nowrap" tabIndex={0} aria-label={full}>
            {relativeTime(iso, lang)}
          </time>
        </TooltipTrigger>
        <TooltipContent>{full}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** "Hora de Buenos Aires" instead of "America/Argentina/Buenos_Aires". */
export function timeZoneLabel(timeZone: string, lang?: Lang) {
  const city = timeZone.split("/").pop()?.replace(/_/g, " ") || timeZone;
  return translate("atsUi.common.timezone", { city }, lang);
}

/** Search box with an icon, full width (people list pattern). */
export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn("relative min-w-0 flex-1 sm:min-w-[240px]", className)}>
      <Search
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        className="pl-9"
        value={value}
        maxLength={120}
        aria-label={label}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

const ALL = "__all__";

/** Inline filter showing "Etapa: Todas" (people list pattern). */
export function FilterSelect({
  label,
  value,
  allLabel,
  options,
  onChange,
  className,
}: {
  label: string;
  value?: string;
  allLabel: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string | undefined) => void;
  className?: string;
}) {
  const { t } = useT();
  const current = options.find((option) => option.value === value)?.label ?? allLabel;
  return (
    <Select
      value={value ?? ALL}
      onValueChange={(next) => onChange(next === ALL ? undefined : next)}
    >
      <SelectTrigger className={cn("w-full sm:w-auto sm:min-w-44", className)} aria-label={label}>
        <SelectValue>{t("atsUi.common.filter", { label, value: current })}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Label in small caps with the value below (record pattern). */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}

/** Underlined tabs, as in the person record. */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
}: {
  tabs: readonly { id: T; label: string; badge?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  idPrefix: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${tab.id}`}
          aria-selected={tab.id === value}
          aria-controls={`${idPrefix}-panel-${tab.id}`}
          tabIndex={tab.id === value ? 0 : -1}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            const index = tabs.findIndex((entry) => entry.id === value);
            const next =
              tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
            onChange(next.id);
            document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
          }}
          onClick={() => onChange(tab.id)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
            tab.id === value
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
          {tab.badge}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({
  id,
  idPrefix,
  active,
  children,
}: {
  id: string;
  idPrefix: string;
  active: boolean;
  children: ReactNode;
}) {
  // Panels stay mounted so unsaved drafts survive switching tabs.
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${id}`}
      aria-labelledby={`${idPrefix}-tab-${id}`}
      hidden={!active}
    >
      {children}
    </div>
  );
}

/**
 * Save model of Selección: a form that keeps a draft (editor tabs, settings) saves with this
 * sticky "Guardar cambios" bar, enabled only with unsaved changes, and confirms with a toast;
 * discrete actions (team members, moves, status) apply at once and confirm with a toast.
 */
export function SaveBar({
  dirty,
  pending,
  disabled,
  label,
  hint,
  extra,
}: {
  dirty: boolean;
  pending?: boolean;
  disabled?: boolean;
  label: string;
  hint?: string;
  extra?: ReactNode;
}) {
  // pr-24 keeps the button clear of the floating Humi bubble (fixed, bottom-right).
  return (
    <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-card/95 py-3 pl-4 pr-24 shadow-sm backdrop-blur">
      {hint && <p className="mr-auto text-sm text-muted-foreground">{hint}</p>}
      {extra}
      <Button type="submit" disabled={disabled || pending || !dirty}>
        {label}
      </Button>
    </div>
  );
}

/** A section that could not load: says so, with a retry (ATS-10). */
export function SectionError({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying?: boolean;
  onRetry: () => void;
}) {
  const { t } = useT();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 p-5 text-sm"
    >
      <p className="min-w-0 flex-1">{message}</p>
      <Button type="button" variant="outline" size="sm" disabled={retrying} onClick={onRetry}>
        {t("atsUi.settings.retry")}
      </Button>
    </div>
  );
}
