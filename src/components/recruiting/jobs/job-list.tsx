import { useId, useRef, useState, type ReactNode } from "react";
import { Ellipsis, Plus, SlidersHorizontal } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { JOB_STATUSES, type RecruitingJob } from "@/lib/recruiting/contracts";
import { atsJobs as en } from "@/locales/en/atsJobs";
import { atsJobs as es } from "@/locales/es/atsJobs";
import { cn } from "@/lib/utils";
import { PublicLinkActions } from "@/components/recruiting/public-link";
import type { PostingVisibility } from "@/lib/recruiting/public-links";

type JobStatus = RecruitingJob["status"];
type Operation = "pause" | "close";
type Labels = typeof es;
type Option = { value: string; label: string };

export type JobListFilters = {
  scope: "assigned" | "all";
  search: string;
  status?: JobStatus;
  department?: string;
  location?: string;
  owner?: string;
};

// Extra values are already-authorized display data from the route or a fixture.
// Missing counts represent unavailable data and must never be rendered as zero.
export type JobListRow = {
  job: RecruitingJob;
  href: string;
  editHref?: string;
  filledCapacity?: number;
  newApplications?: number;
  activeApplications?: number;
  ownerName?: string;
  operations?: readonly Operation[];
  pending?: boolean;
  error?: string;
  /** Public posting state; `path` only when it is visible on the careers portal. */
  /** Without `visibility` while it loads (shows the label, "—"). */
  publicLink?: { visibility?: PostingVisibility; path?: string; label: string };
};

export type JobListProps = {
  locale: "es" | "en";
  timeZone?: string;
  state: "loading" | "ready" | "error" | "forbidden";
  refreshing?: boolean;
  rows: readonly JobListRow[];
  filters: JobListFilters;
  options?: {
    departments?: readonly Option[];
    locations?: readonly Option[];
    owners?: readonly Option[];
  };
  createHref?: string;
  /** Shown under the title: the careers portal address or how to turn it on. */
  banner?: ReactNode;
  onFiltersChange: (filters: JobListFilters) => void;
  onRetry?: () => void;
  onLoadMore?: () => void;
  onOperate?: (id: string, operation: Operation) => void;
};

const ALL = "__all__";

function JobFilter({
  label,
  value,
  options,
  onChange,
  allLabel,
}: {
  label: string;
  value?: string;
  options: readonly Option[];
  onChange: (value: string | undefined) => void;
  allLabel: string;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? ALL}
        onValueChange={(selected) => onChange(selected === ALL ? undefined : selected)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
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
    </div>
  );
}

function JobRowActions({
  row,
  labels,
  onOperate,
}: {
  row: JobListRow;
  labels: Labels;
  onOperate?: JobListProps["onOperate"];
}) {
  const [selected, setSelected] = useState<Operation>();
  const trigger = useRef<HTMLButtonElement>(null);
  const operations = onOperate ? (row.operations ?? []) : [];
  const confirmation = selected && operations.includes(selected) ? selected : undefined;
  if (!row.editHref && operations.length === 0) return null;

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
          {row.editHref && (
            <DropdownMenuItem asChild>
              <a href={row.editHref}>{labels.edit}</a>
            </DropdownMenuItem>
          )}
          {operations.map((operation) => (
            <DropdownMenuItem key={operation} onSelect={() => setSelected(operation)}>
              {labels[operation]}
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
                  {labels[confirmation]} «{row.job.title}»
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirmation === "close" ? labels.closeDescription : labels.pauseDescription}
                  {confirmation === "close" && row.activeApplications !== undefined && (
                    <span className="mt-2 block">
                      {labels.activeApplications} · {row.activeApplications}
                    </span>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{labels.cancel}</AlertDialogCancel>
                <AlertDialogAction onClick={() => onOperate?.(row.job.id, confirmation)}>
                  {labels[confirmation]}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function JobList({
  locale,
  timeZone,
  state,
  refreshing = false,
  rows,
  filters,
  options,
  createHref,
  banner,
  onFiltersChange,
  onRetry,
  onLoadMore,
  onOperate,
}: JobListProps) {
  const labels = locale === "es" ? es : en;
  const formatter = new Intl.DateTimeFormat(locale === "es" ? "es-AR" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
  const [showFilters, setShowFilters] = useState(false);
  const searchId = useId();
  const filtersId = useId();
  const titleId = useId();
  const filterCount = [filters.status, filters.department, filters.location, filters.owner].filter(
    Boolean,
  ).length;
  const hasFilters = filterCount > 0 || filters.search.trim().length > 0;
  const columns = [
    labels.position,
    labels.status,
    labels.capacity,
    labels.newApplications,
    labels.owner,
    labels.activity,
  ];
  const hasPublic = rows.some((row) => row.publicLink);
  const publicLabel = labels.publicPosting;
  const hasActions = rows.some((row) => row.editHref || (onOperate && row.operations?.length));
  const clearFilters = () => onFiltersChange({ scope: filters.scope, search: "" });
  const capacity = (row: JobListRow) => `${row.filledCapacity ?? "—"} / ${row.job.capacity}`;
  const activity = (job: RecruitingJob) => (
    <time dateTime={job.updatedAt}>{formatter.format(new Date(job.updatedAt))}</time>
  );
  const jobLink = (row: JobListRow) => (
    <a href={row.href} className="break-words font-medium text-primary hover:underline">
      {row.job.title}
    </a>
  );
  const publicCell = (row: JobListRow) =>
    !row.publicLink ? (
      "—"
    ) : row.publicLink.path ? (
      <PublicLinkActions path={row.publicLink.path} name={row.job.title} compact />
    ) : (
      <span className="text-sm text-muted-foreground">{row.publicLink.label}</span>
    );
  const status = (job: RecruitingJob) => (
    <Badge variant={job.status === "open" ? "secondary" : "outline"}>
      {labels.statuses[job.status]}
    </Badge>
  );

  return (
    <section aria-labelledby={titleId} className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id={titleId} className="text-2xl font-semibold tracking-tight">
          {labels.title}
        </h1>
        <div className="flex flex-wrap gap-2">
          {state !== "forbidden" && (
            <Button asChild variant="outline">
              <a href="/dashboard/recruiting/interviews">{labels.myInterviews}</a>
            </Button>
          )}
          {state !== "forbidden" && createHref && (
            <Button asChild>
              <a href={createHref}>
                <Plus aria-hidden="true" />
                {labels.create}
              </a>
            </Button>
          )}
        </div>
      </header>
      {state !== "forbidden" && banner}
      {state !== "forbidden" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <JobFilter
              label={labels.scope}
              value={filters.scope === "all" ? undefined : filters.scope}
              allLabel={labels.all}
              options={[{ value: "assigned", label: labels.assigned }]}
              onChange={(scope) =>
                onFiltersChange({
                  ...filters,
                  scope: scope === "assigned" ? "assigned" : "all",
                })
              }
            />
            <div className="grid min-w-0 flex-1 gap-1.5 sm:max-w-xs">
              <Label htmlFor={searchId}>{labels.search}</Label>
              <Input
                id={searchId}
                type="search"
                value={filters.search}
                maxLength={120}
                onChange={(event) => onFiltersChange({ ...filters, search: event.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="lg:hidden"
              aria-expanded={showFilters}
              aria-controls={filtersId}
              onClick={() => setShowFilters(!showFilters)}
            >
              <SlidersHorizontal aria-hidden="true" />
              {labels.filters}
              {filterCount > 0 && ` (${filterCount})`}
            </Button>
          </div>
          <div
            id={filtersId}
            className={cn("flex-wrap items-end gap-3 lg:flex", showFilters ? "flex" : "hidden")}
          >
            <JobFilter
              label={labels.status}
              value={filters.status}
              allLabel={labels.any}
              options={JOB_STATUSES.map((value) => ({
                value,
                label: labels.statuses[value],
              }))}
              onChange={(value) =>
                onFiltersChange({
                  ...filters,
                  status: JOB_STATUSES.find((status) => status === value),
                })
              }
            />
            {options?.departments && (
              <JobFilter
                label={labels.department}
                value={filters.department}
                allLabel={labels.any}
                options={options.departments}
                onChange={(department) => onFiltersChange({ ...filters, department })}
              />
            )}
            {options?.locations && (
              <JobFilter
                label={labels.location}
                value={filters.location}
                allLabel={labels.any}
                options={options.locations}
                onChange={(location) => onFiltersChange({ ...filters, location })}
              />
            )}
            {options?.owners && (
              <JobFilter
                label={labels.owner}
                value={filters.owner}
                allLabel={labels.any}
                options={options.owners}
                onChange={(owner) => onFiltersChange({ ...filters, owner })}
              />
            )}
            {hasFilters && (
              <Button type="button" variant="ghost" onClick={clearFilters}>
                {labels.clear}
              </Button>
            )}
          </div>
        </div>
      )}
      {state === "loading" && (
        <div role="status" className="space-y-2 rounded-lg border p-4">
          <span className="sr-only">{labels.loading}</span>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      )}
      {state === "forbidden" && (
        <p className="rounded-lg border p-5 text-sm" role="status">
          {labels.forbidden}
        </p>
      )}
      {state === "error" && (
        <div className="space-y-3 rounded-lg border p-5">
          <p role="alert">{labels.listError}</p>
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              {labels.retry}
            </Button>
          )}
        </div>
      )}
      {state === "ready" && (
        <div className="space-y-3" aria-busy={refreshing}>
          <p role="status" className="sr-only">
            {refreshing && labels.refreshing}
          </p>
          {rows.length === 0 ? (
            <div className="space-y-3 rounded-lg border p-5">
              <p role="status">{hasFilters ? labels.noMatches : labels.empty}</p>
              {hasFilters && (
                <Button variant="outline" onClick={clearFilters}>
                  {labels.clear}
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden rounded-lg border lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {columns.map((column) => (
                        <TableHead key={column} scope="col">
                          {column}
                        </TableHead>
                      ))}
                      {hasPublic && <TableHead scope="col">{publicLabel}</TableHead>}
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
                        <TableCell>
                          {jobLink(row)}
                          {row.error && (
                            <p role="alert" className="mt-1 text-destructive">
                              {row.error}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>{status(row.job)}</TableCell>
                        <TableCell>{capacity(row)}</TableCell>
                        <TableCell>{row.newApplications ?? "—"}</TableCell>
                        <TableCell>{row.ownerName ?? "—"}</TableCell>
                        <TableCell>{activity(row.job)}</TableCell>
                        {hasPublic && <TableCell>{publicCell(row)}</TableCell>}
                        {hasActions && (
                          <TableCell className="text-right">
                            <JobRowActions {...{ row, labels, onOperate }} />
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="divide-y rounded-lg border lg:hidden">
                {rows.map((row) => (
                  <li key={row.job.id} className="space-y-2 p-4" aria-busy={row.pending}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-2">
                        {jobLink(row)}
                        <div>{status(row.job)}</div>
                      </div>
                      <JobRowActions {...{ row, labels, onOperate }} />
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-muted-foreground">{labels.capacity}</dt>
                        <dd>{capacity(row)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">{labels.newApplications}</dt>
                        <dd>{row.newApplications ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">{labels.owner}</dt>
                        <dd className="break-words">{row.ownerName ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">{labels.activity}</dt>
                        <dd>{activity(row.job)}</dd>
                      </div>
                      {row.publicLink && (
                        <div className="col-span-2">
                          <dt className="text-muted-foreground">{publicLabel}</dt>
                          <dd>{publicCell(row)}</dd>
                        </div>
                      )}
                    </dl>
                    {row.error && (
                      <p role="alert" className="text-sm text-destructive">
                        {row.error}
                      </p>
                    )}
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
