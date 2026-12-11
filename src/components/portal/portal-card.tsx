/**
 * Building blocks of the portal pages: a card with an icon header, an empty state, a per-widget
 * error with retry and a loading skeleton (aria-busy). Brand tokens only.
 */
import type { ComponentType, ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export function PortalCard({
  id,
  icon: IconCmp,
  title,
  action,
  children,
  className,
  bodyClassName,
}: {
  /** Used for the heading id (aria-labelledby). */
  id: string;
  icon?: Icon;
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const headingId = `${id}-title`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgb(58_23_71/0.06),0_4px_16px_-8px_rgb(58_23_71/0.12)]",
        className,
      )}
    >
      <header className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
        <h2 id={headingId} className="flex min-w-0 items-center gap-2.5 text-base font-semibold">
          {IconCmp && (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
              <IconCmp aria-hidden className="h-4 w-4" />
            </span>
          )}
          <span className="truncate">{title}</span>
        </h2>
        {action ? <div className="shrink-0 text-sm">{action}</div> : null}
      </header>
      <div className={cn("px-5 pb-5 pt-4 sm:px-6 sm:pb-6", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({
  icon: IconCmp,
  title,
  body,
  action,
  compact,
}: {
  icon: Icon;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center text-center",
        compact ? "gap-2 py-3" : "gap-3 py-8",
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-full bg-muted text-muted-foreground",
          compact ? "h-10 w-10" : "h-12 w-12",
        )}
      >
        <IconCmp aria-hidden className={compact ? "h-5 w-5" : "h-6 w-6"} />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-semibold">{title}</p>
        {body ? <p className="mx-auto max-w-sm text-sm text-muted-foreground">{body}</p> : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export function WidgetError({ onRetry, message }: { onRetry: () => void; message?: string }) {
  const { t } = useT();
  return (
    <div role="alert" className="flex flex-col items-center gap-2 py-4 text-center text-sm">
      <AlertCircle aria-hidden className="h-5 w-5 text-destructive" />
      <p>{message ?? t("portalUx.widgetError")}</p>
      <button
        type="button"
        className="min-h-11 rounded-md px-3 font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onRetry}
      >
        {t("portal.retry")}
      </button>
    </div>
  );
}

/** Placeholder rows while a widget loads. */
export function WidgetSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  const { t } = useT();
  return (
    <div aria-busy="true" aria-live="polite" className={cn("space-y-3", className)}>
      <span className="sr-only">{t("portal.loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full motion-reduce:animate-none" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/3 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-1/3 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Page heading of the portal: h1 + muted subtitle + optional actions. */
export function PortalPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
