import { humaHead } from "@/lib/page-head";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useDeferredValue, useId, useRef, useState } from "react";
import {
  AddApplicationDialog,
  applicationLabels,
  ApplicationActions,
  ApplicationRows,
  candidateName,
  emptyAddFields,
  type ApplicationRow,
  type Transition,
} from "@/components/recruiting/application/application-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { listRecruitingApplicationsFn } from "@/lib/recruiting-applications.functions";
import { recruitingJobQuery } from "@/lib/recruiting/job-queries";
import { applicationListInputSchema, type ApplicationListInput } from "@/lib/recruiting/contracts";
import {
  recruitingApplicationsQuery,
  useAddRecruitingApplication,
  useTransitionRecruitingApplication,
  rejectionReasonsQuery,
} from "@/lib/recruiting/application-queries";

const ANY = "any";

export const Route = createFileRoute("/dashboard/recruiting/jobs/$jobId/applications/")({
  head: () => humaHead(translate("ats.titles.applications"), translate("ats.titles.description")),
  validateSearch: (raw: Record<string, unknown>) => ({
    stageId: typeof raw.stageId === "string" ? raw.stageId : undefined,
    status:
      raw.status === "active" || raw.status === "rejected" || raw.status === "hired"
        ? raw.status
        : undefined,
    view: raw.view === "board" ? ("board" as const) : undefined,
  }),
  component: PipelineRoute,
});

function PipelineRoute() {
  const { jobId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return <Pipeline key={`${session.user.id}:${session.activeOrganizationId}:${jobId}`} />;
}

function Pipeline() {
  const { jobId } = Route.useParams();
  const { session } = Route.useRouteContext();
  const routeSearch = Route.useSearch();
  const navigate = Route.useNavigate();
  const labels = applicationLabels(useT().lang);
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId ?? "";
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim());
  const [addOpen, setAddOpen] = useState(false);
  const [fields, setFields] = useState(emptyAddFields);
  const [addError, setAddError] = useState<string>();
  const [feedback, setFeedback] = useState<{
    message: string;
    error: boolean;
  }>();
  const [pendingId, setPendingId] = useState<string>();
  const addRequest = useRef<string | undefined>(undefined);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const searchId = useId();
  const stageId = useId();
  const statusId = useId();
  const add = useAddRecruitingApplication();
  const transition = useTransitionRecruitingApplication();
  const parsedFilters = applicationListInputSchema.safeParse({
    jobId,
    status: routeSearch.status,
    stageId: routeSearch.stageId,
    search: term || undefined,
  });
  const filters: ApplicationListInput = parsedFilters.success ? parsedFilters.data : { jobId };
  const canRead = Boolean(
    orgId && parsedFilters.success && (access === "view" || access === "edit"),
  );
  const job = useQuery({
    ...recruitingJobQuery(orgId, jobId),
    enabled: canRead,
    retry: false,
    gcTime: 0,
  });
  const reasons = useQuery({ ...rejectionReasonsQuery(orgId), enabled: canRead, retry: false });
  const scope = recruitingApplicationsQuery(orgId, filters);
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, "pipeline", session.user.id],
    queryFn: ({ pageParam }) =>
      listRecruitingApplicationsFn({
        data: { ...filters, orgId, cursor: pageParam },
      }),
    initialPageParam: undefined as ApplicationListInput["cursor"],
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: canRead && job.isSuccess,
    retry: false,
    gcTime: 0,
  });
  const vacancy = job.data;
  const editable = access === "edit" && vacancy?.myAccess === "edit";
  const mutable = editable && (vacancy?.status === "open" || vacancy?.status === "paused");
  const rows = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.items.map((row) => [row.id, row] as const)),
    ).values(),
  ];
  const restricted = [job.error, query.error].some(
    (error) => error && ["forbidden", "not_found"].includes(peopleErrorCode(error)),
  );

  function focusResult(applicationId: string) {
    requestAnimationFrame(() => {
      const link = document.getElementById(`recruiting-application-${applicationId}`);
      (link ?? heading.current)?.focus();
    });
  }

  async function addApplication() {
    if (!editable || busy.current || vacancy?.status !== "open") return;
    if (!fields.firstName.trim() || !fields.lastName.trim()) {
      setAddError(labels.invalid);
      return;
    }
    setAddError(undefined);
    busy.current = true;
    addRequest.current ??= crypto.randomUUID();
    try {
      const result = await add.mutateAsync({
        orgId,
        jobId,
        requestId: addRequest.current,
        firstName: fields.firstName.trim(),
        lastName: fields.lastName.trim(),
        email: fields.email.trim() || undefined,
        source: fields.source.trim() || undefined,
      });
      if (result.kind !== "ok") {
        setAddError(result.kind === "capacity_reached" ? labels.capacity : labels.conflict);
        return;
      }
      setAddOpen(false);
      setFields(emptyAddFields);
      addRequest.current = undefined;
      setFeedback({ message: labels.added, error: false });
      await query.refetch();
      focusResult(result.application.id);
    } catch (error) {
      const code = peopleErrorCode(error);
      setAddError(
        code === "invalid"
          ? labels.invalid
          : code === "forbidden"
            ? labels.unavailable
            : labels.failed,
      );
    } finally {
      busy.current = false;
    }
  }

  async function move(row: ApplicationRow, next: Transition) {
    if (!mutable || busy.current) return;
    busy.current = true;
    setPendingId(row.id);
    setFeedback(undefined);
    try {
      const result = await transition.mutateAsync({
        ...next,
        orgId,
        jobId,
        applicationId: row.id,
        expectedVersion: row.version,
      });
      setFeedback({
        message: result.kind === "ok" ? labels.moved : labels.conflict,
        error: result.kind !== "ok",
      });
      await query.refetch();
    } catch (error) {
      const code = peopleErrorCode(error);
      setFeedback({
        message:
          code === "invalid"
            ? labels.invalid
            : code === "forbidden" || code === "not_found"
              ? labels.unavailable
              : labels.failed,
        error: true,
      });
      if (code === "forbidden" || code === "not_found") {
        await job.refetch();
        await query.refetch();
      }
    } finally {
      busy.current = false;
      setPendingId(undefined);
      focusResult(row.id);
    }
  }

  if (!canRead || restricted)
    return (
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{labels.unavailable}</p>
        <Button asChild variant="outline">
          <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {labels.jobs}
          </Link>
        </Button>
      </div>
    );
  if (job.isError)
    return (
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{labels.loadError}</p>
        <Button variant="outline" onClick={() => void job.refetch()}>
          {labels.retry}
        </Button>
      </div>
    );
  if (!vacancy)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-56 w-full" />
      </div>
    );
  const view = routeSearch.view ?? "list";
  const stages = routeSearch.stageId
    ? vacancy.stages.filter((stage) => stage.id === routeSearch.stageId)
    : vacancy.stages;
  const filtered = Boolean(term || routeSearch.stageId || routeSearch.status);

  return (
    <section className="space-y-5" aria-labelledby="recruiting-pipeline-heading">
      <Link
        className="text-sm text-primary hover:underline"
        to="/dashboard/recruiting/jobs"
        search={{ status: undefined }}
      >
        {labels.jobs}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{labels.applications}</p>
          <h1
            id="recruiting-pipeline-heading"
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight"
          >
            {vacancy.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{labels.jobStatuses[vacancy.status]}</Badge>
            <span className="text-sm text-muted-foreground">
              {labels.openings} · {vacancy.capacity}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && (
            <Button variant="outline" asChild>
              <Link to="/dashboard/recruiting/jobs/$jobId/edit" params={{ jobId }}>
                {labels.editJob}
              </Link>
            </Button>
          )}
          {editable && vacancy.status === "open" && (
            <AddApplicationDialog
              labels={labels}
              open={addOpen}
              fields={fields}
              pending={add.isPending}
              error={addError}
              onOpenChange={(open) => {
                setAddOpen(open);
                if (!open) {
                  setFields(emptyAddFields);
                  setAddError(undefined);
                  addRequest.current = undefined;
                }
              }}
              onFieldsChange={(value) => {
                setFields(value);
                addRequest.current = undefined;
                setAddError(undefined);
              }}
              onSubmit={() => void addApplication()}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-32 flex-1 gap-1.5 sm:max-w-64">
          <Label htmlFor={searchId}>{labels.search}</Label>
          <Input
            id={searchId}
            type="search"
            value={search}
            maxLength={120}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={stageId}>{labels.stages}</Label>
          <select
            id={stageId}
            value={routeSearch.stageId ?? ANY}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            onChange={(event) =>
              void navigate({
                search: {
                  ...routeSearch,
                  stageId: event.target.value === ANY ? undefined : event.target.value,
                },
                replace: true,
              })
            }
          >
            <option value={ANY}>{labels.allStages}</option>
            {vacancy.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={statusId}>{labels.status}</Label>
          <select
            id={statusId}
            value={routeSearch.status ?? ANY}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            onChange={(event) => {
              const selected = event.target.value;
              const status =
                selected === "active" || selected === "rejected" || selected === "hired"
                  ? selected
                  : undefined;
              void navigate({
                search: { ...routeSearch, status },
                replace: true,
              });
            }}
          >
            <option value={ANY}>{labels.status}</option>
            {Object.entries(labels.statuses).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-1">
          {(["list", "board"] as const).map((mode) => (
            <Button
              key={mode}
              variant={view === mode ? "secondary" : "outline"}
              aria-pressed={view === mode}
              onClick={() =>
                void navigate({
                  search: {
                    ...routeSearch,
                    view: mode === "board" ? "board" : undefined,
                  },
                  replace: true,
                })
              }
            >
              {labels[mode]}
            </Button>
          ))}
        </div>
      </div>
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "text-sm text-destructive" : "text-sm"}
        >
          {feedback.message}
        </p>
      )}
      {query.isPending ? (
        <div role="status" aria-label={labels.loading}>
          <Skeleton className="h-36 w-full" />
        </div>
      ) : query.isError && !query.isFetchNextPageError ? (
        <div className="space-y-2 rounded-lg border p-4">
          <p role="alert">{labels.loadError}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            {labels.retry}
          </Button>
        </div>
      ) : rows.length ? (
        <ApplicationRows
          rows={rows}
          stages={stages}
          mode={view}
          labels={labels}
          renderName={(row) => (
            <Link
              id={`recruiting-application-${row.id}`}
              className="font-medium text-primary hover:underline"
              to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
              params={{ jobId, applicationId: row.id }}
              search={routeSearch}
            >
              {candidateName(row)}
            </Link>
          )}
          renderActions={
            mutable
              ? (row) => (
                  <ApplicationActions
                    row={row}
                    stages={vacancy.stages}
                    labels={labels}
                    pending={Boolean(pendingId)}
                    reasons={reasons.data}
                    onTransition={(target, command) => void move(target, command)}
                  />
                )
              : undefined
          }
        />
      ) : (
        <p role="status" className="rounded-lg border p-6 text-sm text-muted-foreground">
          {filtered ? labels.noMatches : labels.empty}
        </p>
      )}
      {query.isFetchNextPageError && <p role="alert">{labels.loadError}</p>}
      {query.hasNextPage && (
        <Button
          variant="outline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? labels.loadingMore : labels.more}
        </Button>
      )}
    </section>
  );
}
