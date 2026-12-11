import { useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Briefcase, CalendarClock, Ellipsis, Plus, SearchX } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EmptyState,
  FilterSelect,
  JobStatusBadge,
  PersonName,
  RecruitingPageHeader,
  RelativeTime,
  SearchBox,
  ToneBadge,
} from "@/components/recruiting/recruiting-ui";
import { JOB_STATUSES, type RecruitingJob } from "@/lib/recruiting/contracts";
import { translate } from "@/lib/i18n";
import { atsJobs as en } from "@/locales/en/atsJobs";
import { atsJobs as es } from "@/locales/es/atsJobs";
import { PublicLinkActions } from "@/components/recruiting/public-link";
import type { PostingVisibility } from "@/lib/recruiting/public-links";
import { jobLinkAction, type JobOperation } from "@/lib/recruiting/job-actions";

type Operation = JobOperation;
type Labels = typeof es;

export type JobListFilters = {
  scope: "assigned" | "all";
  search: string;
  status?: RecruitingJob["status"];
};

// Extra values are already-authorized display data from the route.
// Missing counts represent unavailable data and must never be rendered as zero.
export type JobListRow = {
  job: RecruitingJob;
  jobId: string;
  canEdit?: boolean;
  filledCapacity?: number;
  newApplications?: number;
  activeApplications?: number;
  /** Still-open applications of a closed or archived vacancy. */
  unresolvedApplications?: number;
  ownerName?: string;
  operations?: readonly Operation[];
  pending?: boolean;
  error?: string;
  /** Public posting state; `path` only when it is visible on the careers portal. */
  publicLink?: {
    visibility?: PostingVisibility;
    path?: string;
    label: string;
    /** Visible on the portal but taking no applications (the banner says why). */
    noApply?: string;
    /** Closing date already formatted, while the posting is public. */
    closesOn?: string;
  };
};

export type JobListKpis = {
  open?: number;
  active?: number;
  unreviewed?: number;
  myInterviews?: number;
};

export type JobListProps = {
  locale: "es" | "en";
  timeZone?: string;
  state: "loading" | "ready" | "error" | "forbidden";
  refreshing?: boolean;
  rows: readonly JobListRow[];
  filters: JobListFilters;
  kpis?: JobListKpis;
  canCreate?: boolean;
  /** Extra header actions shown first (e.g. "Configurar" for owners and admins). */
  headerActions?: ReactNode;
  /** Careers portal line under the KPIs. */
  banner?: ReactNode;
  onFiltersChange: (filters: JobListFilters) => void;
  onRetry?: () => void;
  onLoadMore?: () => void;
  onOperate?: (id: string, operation: Operation) => void;
};

const tr = (key: string, lang: "es" | "en", vars?: Record<string, string | number>) =>
  translate(`atsUi.${key}`, vars, lang);

function JobRowActions({
  row,
  labels,
  locale,
  onOperate,
}: {
  row: JobListRow;
  labels: Labels;
  locale: "es" | "en";
  onOperate?: JobListProps["onOperate"];
}) {
  const [selected, setSelected] = useState<Operation>();
  const trigger = useRef<HTMLButtonElement>(null);
  const operations = onOperate ? (row.operations ?? []) : [];
  const confirmation = selected && operations.includes(selected) ? selected : undefined;
  const label = (operation: Operation) =>
    operation === "open" ? tr("jobs.open", locale) : labels[operation];
  const description = (operation: Operation) =>
    operation === "open"
      ? tr("jobs.openDescription", locale)
      : operation === "close"
        ? labels.closeDescription
        : operation === "discard"
          ? labels.discardDescription
          : labels.pauseDescription;
  // ATS-16: readers get "Ver vacante" (the editor in read-only mode).
  const link = jobLinkAction(Boolean(row.canEdit));

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            size="icon"
            disabled={row.pending}
            aria-label={`${labels.actions} — ${row.job.title}`}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link to="/dashboard/recruiting/jobs/$jobId/edit" params={{ jobId: row.jobId }}>
              {link === "edit" ? labels.edit : labels.view}
            </Link>
          </DropdownMenuItem>
          {operations.map((operation) => (
            <DropdownMenuItem
              key={operation}
              className={operation === "discard" ? "text-red-700 focus:text-red-800" : undefined}
              onSelect={() => setSelected(operation)}
            >
              {label(operation)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setSelected(undefined);
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const button = trigger.current;
            if (button && !button.disabled) button.focus();
            else button?.closest("tr, li")?.querySelector<HTMLElement>("a[href]")?.focus();
          }}
        >
          {confirmation && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {label(confirmation)} «{row.job.title}»
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {description(confirmation)}
                  {confirmation === "close" && row.activeApplications !== undefined && (
                    <span className="mt-2 block">
                      {labels.activeApplications} · {row.activeApplications}
                    </span>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{labels.cancel}</AlertDialogCancel>
                <AlertDialogAction
                  className={
                    confirmation === "discard"
                      ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      : undefined
                  }
                  onClick={() => onOperate?.(row.job.id, confirmation)}
                >
                  {label(confirmation)}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Kpis({ kpis, locale }: { kpis: JobListKpis; locale: "es" | "en" }) {
  const value = (count?: number) => (count === undefined ? "—" : String(count));
  const items = [
    { label: tr("jobs.kpis.open", locale), value: value(kpis.open) },
    { label: tr("jobs.kpis.active", locale), value: value(kpis.active) },
    { label: tr("jobs.kpis.unreviewed", locale), value: value(kpis.unreviewed) },
    { label: tr("jobs.kpis.myInterviews", locale), value: value(kpis.myInterviews) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label} className="p-4">
          <p className="text-xs text-muted-foreground">{item.label}</p>
          <p className="mt-1 text-2xl font-bold">{item.value}</p>
        </Card>
      ))}
    </div>
  );
}

export function JobList({
  locale,
  timeZone,
  state,
  refreshing = false,
  rows,
  filters,
  kpis,
  canCreate,
  headerActions,
  banner,
  onFiltersChange,
  onRetry,
  onLoadMore,
  onOperate,
}: JobListProps) {
  const labels = locale === "es" ? es : en;
  const hasFilters =
    Boolean(filters.status) || filters.search.trim().length > 0 || filters.scope !== "all";
  const clearFilters = () => onFiltersChange({ scope: "all", search: "" });
  const hasPublic = rows.some((row) => row.publicLink);
  // Every listed vacancy has at least "Ver vacante" or "Editar".
  const hasActions = rows.length > 0;
  const capacity = (row: JobListRow) =>
    tr("jobs.capacity", locale, {
      filled: row.filledCapacity ?? "—",
      total: row.job.capacity,
    });
  const unreviewed = (row: JobListRow) =>
    row.unresolvedApplications ? (
      <ToneBadge tone="neutral">
        {tr("jobs.unresolvedCount", locale, { count: row.unresolvedApplications })}
      </ToneBadge>
    ) : row.newApplications === undefined ? (
      <span className="text-muted-foreground">—</span>
    ) : row.newApplications > 0 ? (
      <ToneBadge tone="brand">
        {tr("jobs.unreviewedCount", locale, { count: row.newApplications })}
      </ToneBadge>
    ) : (
      <span className="text-muted-foreground">0</span>
    );
  const jobLink = (row: JobListRow, className = "") => (
    <Link
      to="/dashboard/recruiting/jobs/$jobId/applications"
      params={{ jobId: row.jobId }}
      search={{ stageId: undefined, status: undefined, view: undefined }}
      className={`break-words font-medium text-foreground hover:text-primary hover:underline ${className}`}
    >
      {row.job.title}
    </Link>
  );
  const publicCell = (row: JobListRow) =>
    !row.publicLink ? (
      "—"
    ) : row.publicLink.path ? (
      <div className="space-y-1">
        <PublicLinkActions path={row.publicLink.path} name={row.job.title} compact />
        {row.publicLink.noApply && (
          <p className="text-xs font-medium text-amber-800">{row.publicLink.noApply}</p>
        )}
        {row.publicLink.closesOn && (
          <p className="text-xs text-muted-foreground">
            {tr("jobs.closesUntil", locale, { date: row.publicLink.closesOn })}
          </p>
        )}
      </div>
    ) : (
      <span className="text-sm text-muted-foreground">{row.publicLink.label}</span>
    );
  const status = (job: RecruitingJob) => (
    <JobStatusBadge status={job.status} label={labels.statuses[job.status]} />
  );

  return (
    <section className="space-y-6 pb-20 lg:pb-0">
      <RecruitingPageHeader
        title={tr("jobs.title", locale)}
        subtitle={tr("jobs.subtitle", locale)}
        actions={
          state !== "forbidden" && (
            <>
              {headerActions}
              <Button asChild variant="outline">
                <Link to="/dashboard/recruiting/interviews">
                  <CalendarClock aria-hidden="true" />
                  {labels.myInterviews}
                </Link>
              </Button>
              {canCreate && (
                <Button asChild>
                  <Link to="/dashboard/recruiting/jobs/new">
                    <Plus aria-hidden="true" />
                    {labels.create}
                  </Link>
                </Button>
              )}
            </>
          )
        }
      />
      {state !== "forbidden" && kpis && <Kpis kpis={kpis} locale={locale} />}
      {state !== "forbidden" && banner}
      {state !== "forbidden" && (
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox
            value={filters.search}
            label={labels.search}
            placeholder={tr("jobs.searchPlaceholder", locale)}
            onChange={(search) => onFiltersChange({ ...filters, search })}
          />
          <FilterSelect
            label={tr("jobs.status", locale)}
            value={filters.status}
            allLabel={tr("common.all", locale)}
            options={JOB_STATUSES.filter((value) => value !== "archived").map((value) => ({
              value,
              label: labels.statuses[value],
            }))}
            onChange={(value) =>
              onFiltersChange({
                ...filters,
                status: JOB_STATUSES.find((entry) => entry === value),
              })
            }
          />
          <FilterSelect
            label={tr("jobs.scope", locale)}
            value={filters.scope === "assigned" ? "assigned" : undefined}
            allLabel={tr("jobs.scopeAll", locale)}
            options={[{ value: "assigned", label: tr("jobs.scopeMine", locale) }]}
            onChange={(value) =>
              onFiltersChange({ ...filters, scope: value === "assigned" ? "assigned" : "all" })
            }
          />
          {hasFilters && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              {tr("common.clear", locale)}
            </Button>
          )}
        </div>
      )}
      {state === "loading" && (
        <div role="status" className="space-y-2 rounded-xl border p-4">
          <span className="sr-only">{labels.loading}</span>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      )}
      {state === "forbidden" && <EmptyState icon={Briefcase} title={labels.forbidden} />}
      {state === "error" && (
        <EmptyState
          role="alert"
          icon={Briefcase}
          title={labels.listError}
          action={
            onRetry && (
              <Button variant="outline" onClick={onRetry}>
                {labels.retry}
              </Button>
            )
          }
        />
      )}
      {state === "ready" && (
        <div className="space-y-3" aria-busy={refreshing}>
          <p role="status" className="sr-only">
            {refreshing && labels.refreshing}
          </p>
          {rows.length === 0 ? (
            hasFilters ? (
              <EmptyState
                icon={SearchX}
                title={tr("jobs.noMatchesTitle", locale)}
                description={tr("jobs.noMatchesBody", locale)}
                action={
                  <Button variant="outline" onClick={clearFilters}>
                    {tr("common.clear", locale)}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Briefcase}
                title={tr("jobs.emptyTitle", locale)}
                description={tr("jobs.emptyBody", locale)}
                action={
                  canCreate && (
                    <Button asChild>
                      <Link to="/dashboard/recruiting/jobs/new">
                        <Plus aria-hidden="true" />
                        {labels.create}
                      </Link>
                    </Button>
                  )
                }
              />
            )
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-xl border bg-card lg:block">
                <Table>
                  <TableHeader>
                    <TableRow className="[&>th]:whitespace-nowrap">
                      <TableHead scope="col">{labels.position}</TableHead>
                      <TableHead scope="col">{labels.status}</TableHead>
                      <TableHead scope="col">{tr("jobs.capacityShort", locale)}</TableHead>
                      <TableHead scope="col">{tr("jobs.unreviewed", locale)}</TableHead>
                      <TableHead scope="col">{labels.owner}</TableHead>
                      <TableHead scope="col">{labels.activity}</TableHead>
                      {hasPublic && <TableHead scope="col">{labels.publicPosting}</TableHead>}
                      {hasActions && (
                        <TableHead scope="col">
                          <span className="sr-only">{labels.actions}</span>
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.job.id} aria-busy={row.pending}>
                        <TableCell className="max-w-80 whitespace-normal">
                          {jobLink(row)}
                          {row.error && (
                            <p role="alert" className="mt-1 text-destructive">
                              {row.error}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>{status(row.job)}</TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {row.filledCapacity ?? "—"} / {row.job.capacity}
                        </TableCell>
                        <TableCell>{unreviewed(row)}</TableCell>
                        <TableCell className="max-w-56">
                          {row.ownerName ? (
                            <PersonName name={row.ownerName} />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          <RelativeTime iso={row.job.updatedAt} timeZone={timeZone} />
                        </TableCell>
                        {hasPublic && <TableCell>{publicCell(row)}</TableCell>}
                        {hasActions && (
                          <TableCell className="text-right">
                            <JobRowActions {...{ row, labels, locale, onOperate }} />
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card lg:hidden">
                {rows.map((row) => (
                  <li
                    key={row.job.id}
                    className="flex items-start gap-2 p-4"
                    aria-busy={row.pending}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {jobLink(row, "block")}
                      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        {status(row.job)}
                        <span>{capacity(row)}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {row.unresolvedApplications
                          ? `${tr("jobs.unresolvedCount", locale, { count: row.unresolvedApplications })} · `
                          : row.newApplications !== undefined &&
                            `${tr("jobs.unreviewedCount", locale, { count: row.newApplications })} · `}
                        <RelativeTime iso={row.job.updatedAt} timeZone={timeZone} />
                      </p>
                      {row.publicLink && row.publicLink.label !== "—" && (
                        // ATS-17: the posting state, with Copy and Open while it is public.
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <span className="text-muted-foreground">{labels.publicPosting}:</span>
                          {publicCell(row)}
                        </div>
                      )}
                      {row.error && (
                        <p role="alert" className="text-sm text-destructive">
                          {row.error}
                        </p>
                      )}
                    </div>
                    <JobRowActions {...{ row, labels, locale, onOperate }} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {onLoadMore && (
            <Button variant="outline" disabled={refreshing} onClick={onLoadMore}>
              {labels.more}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
