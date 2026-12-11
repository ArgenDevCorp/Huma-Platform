import { humaHead } from "@/lib/page-head";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate as useRouterNavigate } from "@tanstack/react-router";
import { useDeferredValue, useRef, useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  BackLink,
  EmptyState,
  FilterSelect,
  JobStatusBadge,
  RecruitingPageHeader,
  SearchBox,
} from "@/components/recruiting/recruiting-ui";
import { Columns3, Eye, List, Pencil, Play, SearchX, Share2, Users } from "lucide-react";
import { ConfirmAction } from "@/components/recruiting/jobs/job-editor";
import { emptyPipeline } from "@/lib/recruiting/job-actions";
import { toast } from "sonner";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { listRecruitingApplicationsFn } from "@/lib/recruiting-applications.functions";
import { recruitingJobQuery, useRecruitingJobCommand } from "@/lib/recruiting/job-queries";
import { applicationListInputSchema, type ApplicationListInput } from "@/lib/recruiting/contracts";
import {
  recruitingApplicationsQuery,
  useAddRecruitingApplication,
  useTransitionRecruitingApplication,
  rejectionReasonsQuery,
} from "@/lib/recruiting/application-queries";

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
  const { lang } = useT();
  const labels = applicationLabels(lang);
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
  const { t } = useT();
  const routerNavigate = useRouterNavigate();
  const add = useAddRecruitingApplication();
  const jobCommand = useRecruitingJobCommand();
  const [confirmOpen, setConfirmOpen] = useState(false);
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
  // Unfiltered first page: stage counts for the funnel and filled openings for the header.
  const overview = useQuery({
    queryKey: [
      ...recruitingApplicationsQuery(orgId, { jobId }).queryKey,
      "overview",
      session.user.id,
    ],
    queryFn: () => listRecruitingApplicationsFn({ data: { orgId, jobId, limit: 100 } }),
    enabled: canRead && job.isSuccess,
    retry: false,
    gcTime: 0,
  });
  const overviewComplete = overview.data && !overview.data.nextCursor;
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
      toast.success(labels.added);
      await Promise.all([query.refetch(), overview.refetch()]);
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
      if (result.kind === "ok") toast.success(labels.moved);
      else setFeedback({ message: labels.conflict, error: true });
      await Promise.all([query.refetch(), overview.refetch()]);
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
      <EmptyState
        role="alert"
        icon={Users}
        title={labels.unavailable}
        action={
          <Button asChild variant="outline">
            <Link to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
              {t("atsUi.pipeline.back")}
            </Link>
          </Button>
        }
      />
    );
  if (job.isError)
    return (
      <EmptyState
        role="alert"
        icon={Users}
        title={labels.loadError}
        action={
          <Button variant="outline" onClick={() => void job.refetch()}>
            {labels.retry}
          </Button>
        }
      />
    );
  if (!vacancy)
    return (
      <div role="status" aria-label={labels.loading}>
        <Skeleton className="h-56 w-full" />
      </div>
    );
  const view = routeSearch.view ?? "list";
  const orderedStages = [...vacancy.stages].sort((a, b) => a.position - b.position);
  const stages = routeSearch.stageId
    ? orderedStages.filter((stage) => stage.id === routeSearch.stageId)
    : orderedStages;
  const filtered = Boolean(term || routeSearch.stageId || routeSearch.status);
  const counts = new Map<string, number>();
  for (const item of overview.data?.items ?? [])
    counts.set(item.stageId, (counts.get(item.stageId) ?? 0) + 1);
  const filled = overviewComplete
    ? (overview.data?.items ?? []).filter((item) => item.status === "hired").length
    : undefined;
  const setSearchParams = (patch: Partial<typeof routeSearch>) =>
    void navigate({ search: { ...routeSearch, ...patch }, replace: true });
  const openAdd = editable && vacancy.status === "open";
  // ATS-15: an empty draft or paused vacancy says how to start receiving applications.
  const empty = emptyPipeline(vacancy.status, editable);
  const emptyMessage = {
    open: t("atsUi.pipeline.emptyBody"),
    openReadOnly: t("atsUi.pipeline.emptyOpenReadOnly"),
    draft: t("atsUi.pipeline.emptyDraft"),
    paused: t("atsUi.pipeline.emptyPaused"),
    closed: t("atsUi.pipeline.emptyClosed"),
  }[empty.message];
  const openJob = () => {
    if (jobCommand.isPending) return;
    jobCommand.mutate(
      {
        orgId,
        action: "set_status",
        jobId,
        expectedVersion: vacancy.version,
        status: "open",
      },
      {
        onSuccess: async (result) => {
          if (result.kind === "ok") toast.success(t("atsUi.common.saved"));
          else toast.error(labels.conflict);
          await job.refetch();
        },
        onError: () => toast.error(labels.failed),
      },
    );
  };

  return (
    <section className="space-y-6 pb-20 md:pb-0" aria-labelledby="recruiting-pipeline-heading">
      <RecruitingPageHeader
        back={
          <BackLink to="/dashboard/recruiting/jobs" search={{ status: undefined }}>
            {t("atsUi.pipeline.back")}
          </BackLink>
        }
        title={vacancy.title}
        size="md"
        headingId="recruiting-pipeline-heading"
        headingRef={heading}
        badges={
          <>
            <JobStatusBadge status={vacancy.status} label={labels.jobStatuses[vacancy.status]} />
            <span className="text-sm text-muted-foreground">
              {t("atsUi.pipeline.capacity", {
                filled: filled ?? "—",
                total: vacancy.capacity,
              })}
            </span>
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/dashboard/recruiting/jobs/$jobId/edit" params={{ jobId }}>
                {editable ? <Pencil aria-hidden="true" /> : <Eye aria-hidden="true" />}
                {editable ? labels.editJob : t("atsUi.pipeline.viewJob")}
              </Link>
            </Button>
            {openAdd && (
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
          </>
        }
      />
      {overview.data && overview.data.items.length > 0 && (
        <nav aria-label={t("atsUi.pipeline.funnel")} className="overflow-x-auto">
          <ol className="flex min-w-max gap-2">
            {orderedStages.map((stage) => {
              const selected = routeSearch.stageId === stage.id;
              return (
                <li key={stage.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={t("atsUi.pipeline.funnelFilter", { stage: stage.name })}
                    onClick={() => setSearchParams({ stageId: selected ? undefined : stage.id })}
                    className={`flex min-w-28 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected ? "border-ciruela bg-lima/50" : "bg-card hover:bg-muted"
                    }`}
                  >
                    <span className="text-xs text-muted-foreground">{stage.name}</span>
                    <span className="text-xl font-bold tabular-nums">
                      {overviewComplete ? (counts.get(stage.id) ?? 0) : "—"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={search}
          onChange={setSearch}
          label={labels.search}
          placeholder={t("atsUi.pipeline.searchPlaceholder")}
        />
        <FilterSelect
          label={t("atsUi.pipeline.stage")}
          value={routeSearch.stageId}
          allLabel={t("atsUi.common.all")}
          options={orderedStages.map((stage) => ({ value: stage.id, label: stage.name }))}
          onChange={(value) => setSearchParams({ stageId: value })}
          className="sm:max-w-60"
        />
        <FilterSelect
          label={t("atsUi.pipeline.status")}
          value={routeSearch.status}
          allLabel={t("atsUi.common.allMasculine")}
          options={Object.entries(labels.statuses).map(([value, label]) => ({ value, label }))}
          onChange={(value) =>
            setSearchParams({
              status:
                value === "active" || value === "rejected" || value === "hired" ? value : undefined,
            })
          }
        />
        {filtered && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setSearchParams({ stageId: undefined, status: undefined });
            }}
          >
            {t("atsUi.common.clear")}
          </Button>
        )}
        <ToggleGroup
          type="single"
          variant="outline"
          value={view}
          aria-label={t("atsUi.pipeline.view")}
          className="ml-auto"
          onValueChange={(mode) => {
            if (mode === "list" || mode === "board")
              setSearchParams({ view: mode === "board" ? "board" : undefined });
          }}
        >
          <ToggleGroupItem value="list" aria-label={t("atsUi.pipeline.list")}>
            <List aria-hidden="true" />
            <span className="hidden sm:inline">{t("atsUi.pipeline.list")}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="board" aria-label={t("atsUi.pipeline.board")}>
            <Columns3 aria-hidden="true" />
            <span className="hidden sm:inline">{t("atsUi.pipeline.board")}</span>
          </ToggleGroupItem>
        </ToggleGroup>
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
        <EmptyState
          role="alert"
          icon={Users}
          title={labels.loadError}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              {labels.retry}
            </Button>
          }
        />
      ) : rows.length ? (
        <ApplicationRows
          rows={rows}
          stages={stages}
          mode={view}
          labels={labels}
          jobClosed={vacancy.status === "closed" || vacancy.status === "archived"}
          renderName={(row) => (
            <Link
              id={`recruiting-application-${row.id}`}
              className="font-medium text-foreground hover:text-primary hover:underline"
              to="/dashboard/recruiting/jobs/$jobId/applications/$applicationId"
              params={{ jobId, applicationId: row.id }}
              search={routeSearch}
            >
              {candidateName(row)}
            </Link>
          )}
          renderActions={(row) => (
            <ApplicationActions
              row={row}
              stages={vacancy.stages}
              labels={labels}
              pending={Boolean(pendingId)}
              reasons={reasons.data}
              reasonsStatus={reasons.status}
              onRetryReasons={() => void reasons.refetch()}
              onTransition={mutable ? (target, command) => void move(target, command) : undefined}
              menuExtra={
                <DropdownMenuItem
                  onSelect={() =>
                    void routerNavigate({
                      to: "/dashboard/recruiting/jobs/$jobId/applications/$applicationId",
                      params: { jobId, applicationId: row.id },
                      search: routeSearch,
                    })
                  }
                >
                  {t("atsUi.pipeline.open")}
                </DropdownMenuItem>
              }
            />
          )}
        />
      ) : filtered ? (
        <EmptyState
          icon={SearchX}
          title={t("atsUi.pipeline.noMatchesTitle")}
          description={t("atsUi.pipeline.noMatchesBody")}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setSearchParams({ stageId: undefined, status: undefined });
              }}
            >
              {t("atsUi.common.clear")}
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={Users}
          title={t("atsUi.pipeline.emptyTitle")}
          description={emptyMessage}
          action={
            empty.action ? (
              <Button onClick={() => setConfirmOpen(true)} disabled={jobCommand.isPending}>
                <Play aria-hidden="true" />
                {empty.action === "open"
                  ? t("atsUi.pipeline.openJob")
                  : t("atsUi.pipeline.resumeJob")}
              </Button>
            ) : (
              openAdd && (
                <>
                  <Button onClick={() => setAddOpen(true)}>{labels.add}</Button>
                  <Button variant="outline" asChild>
                    <Link
                      to="/dashboard/recruiting/jobs/$jobId/edit"
                      params={{ jobId }}
                      search={{ tab: "posting" }}
                    >
                      <Share2 aria-hidden="true" />
                      {t("atsUi.pipeline.shareJob")}
                    </Link>
                  </Button>
                </>
              )
            )
          }
        />
      )}
      <ConfirmAction
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={
          empty.action === "resume" ? t("atsUi.pipeline.resumeJob") : t("atsUi.pipeline.openJob")
        }
        description={
          empty.action === "resume"
            ? t("atsUi.pipeline.resumeDescription")
            : t("atsUi.jobs.openDescription")
        }
        action={
          empty.action === "resume" ? t("atsUi.pipeline.resumeJob") : t("atsUi.pipeline.openJob")
        }
        cancel={labels.cancel}
        onConfirm={() => {
          setConfirmOpen(false);
          openJob();
        }}
      />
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
