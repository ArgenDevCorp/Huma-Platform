import { humaHead } from "@/lib/page-head";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useDeferredValue, useState } from "react";
import { JobList, type JobListFilters } from "@/components/recruiting/jobs/job-list";
import { listRecruitingJobsFn } from "@/lib/recruiting-jobs.functions";
import { jobStatusSchema, type JobListInput } from "@/lib/recruiting/contracts";
import { recruitingJobKeys, useRecruitingJobCommand } from "@/lib/recruiting/job-queries";
import { translate, useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import {
  getRecruitingPublicLinksFn,
  listRecruitingPostingLinksFn,
} from "@/lib/recruiting-links.functions";
import { CareersPortalNotice } from "@/components/recruiting/public-link";
import { ModuleSettingsButton } from "@/components/settings/module-settings-button";
import { isPostingVisible, postingPath, postingVisibility } from "@/lib/recruiting/public-links";
import { listMyInterviewsFn } from "@/lib/recruiting-my-interviews.functions";
import { DEFAULT_TIMEZONE } from "@/lib/org-today";

export const Route = createFileRoute("/dashboard/recruiting/jobs/")({
  head: () => humaHead(translate("ats.titles.jobs"), translate("ats.titles.description")),
  validateSearch: (search: Record<string, unknown>) => {
    const status = jobStatusSchema.safeParse(search.status);
    return { status: status.success ? status.data : undefined };
  },
  component: JobsPage,
});

function JobsPage() {
  const { session } = Route.useRouteContext();
  const { status } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { lang, t } = useT();
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId;
  const member = session.memberships.find((membership) => membership.organizationId === orgId);
  const [scope, setScope] = useState<JobListFilters["scope"]>("all");
  const [search, setSearch] = useState("");
  const [operating, setOperating] = useState<{ id: string; error?: string }>();
  const command = useRecruitingJobCommand();
  const searchTerm = useDeferredValue(search.trim());
  const filters: JobListInput = { status, search: searchTerm || undefined, scope };
  const canList = Boolean(orgId) && (access === "view" || access === "edit");
  const jobs = useInfiniteQuery({
    queryKey: [...recruitingJobKeys.list(orgId ?? "", filters), "infinite", session.user.id],
    queryFn: ({ pageParam }) =>
      listRecruitingJobsFn({
        data: { ...filters, orgId: orgId ?? "", cursor: pageParam },
      }),
    initialPageParam: undefined as JobListInput["cursor"],
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: canList,
    retry: false,
    gcTime: 0,
  });
  const denied = !canList || (jobs.isError && peopleErrorCode(jobs.error) === "forbidden");
  const state = denied
    ? "forbidden"
    : jobs.isPending
      ? "loading"
      : jobs.isError && !jobs.isFetchNextPageError
        ? "error"
        : "ready";
  const uniqueJobs = new Map(
    (jobs.data?.pages ?? []).flatMap(({ items }) => items.map((job) => [job.id, job] as const)),
  );
  const jobIds = [...uniqueJobs.keys()].sort();
  const links = useQuery({
    queryKey: ["recruiting-public-links", orgId, session.user.id],
    queryFn: () => getRecruitingPublicLinksFn({ data: { orgId: orgId ?? "" } }),
    enabled: canList,
    retry: false,
  });
  const postings = useQuery({
    queryKey: ["recruiting-posting-links", orgId, session.user.id, jobIds],
    // The server takes up to 200 IDs per call; "load more" can go past that.
    queryFn: async () => {
      const chunks: string[][] = [];
      for (let i = 0; i < jobIds.length; i += 200) chunks.push(jobIds.slice(i, i + 200));
      const pages = await Promise.all(
        chunks.map((ids) =>
          listRecruitingPostingLinksFn({ data: { orgId: orgId ?? "", jobIds: ids } }),
        ),
      );
      return pages.flat();
    },
    enabled: canList && jobIds.length > 0,
    // Searching or loading more changes the key: keep the column while the new IDs load.
    placeholderData: keepPreviousData,
    retry: false,
  });
  const myInterviews = useQuery({
    queryKey: ["recruiting-my-interviews", orgId, session.user.id],
    queryFn: () => listMyInterviewsFn({ data: { orgId: orgId ?? "" } }),
    enabled: canList,
    retry: false,
  });
  const weekAhead = Date.now() + 7 * 24 * 3600 * 1000;
  const loaded = [...uniqueJobs.values()];
  // Sums over the loaded pages only: without a complete list a count would be misleading.
  const complete =
    state === "ready" && !jobs.hasNextPage && !status && !searchTerm && scope === "all";
  const sum = (pick: (job: (typeof loaded)[number]) => number | undefined) => {
    if (!complete) return undefined;
    let total = 0;
    for (const job of loaded) {
      if (job.status !== "open" && job.status !== "paused") continue;
      const value = pick(job);
      if (value === undefined) return undefined;
      total += value;
    }
    return total;
  };
  const kpis = {
    open: complete ? loaded.filter((job) => job.status === "open").length : undefined,
    active: sum((job) => job.summary?.active),
    unreviewed: sum((job) => job.summary?.newApplications),
    myInterviews: myInterviews.data?.filter(
      (entry) =>
        !entry.cancelledAt &&
        Date.parse(entry.startsAt) >= Date.now() - 3600 * 1000 &&
        Date.parse(entry.startsAt) <= weekAhead,
    ).length,
  };
  const postingByJob = new Map((postings.data ?? []).map((posting) => [posting.jobId, posting]));
  const canConfigure = member?.role === "owner" || member?.role === "admin";
  // The "no recibe postulaciones" banner only while a loaded posting is visible without them.
  const anyNoApply = [...uniqueJobs.values()].some(
    (job) => postingVisibility(links.data, postingByJob.get(job.id), job.status) === "no_apply",
  );
  const visibilityLabel = {
    portal_off: t("ats.links.portalOff"),
    not_published: t("ats.links.notPublished"),
    not_open: t("ats.links.notOpen"),
    expired: t("ats.links.expired"),
    public: "",
    no_apply: "",
  } as const;

  return (
    <JobList
      locale={lang}
      timeZone={member?.organizationTimezone}
      state={state}
      rows={
        state === "ready"
          ? [...uniqueJobs.values()].map((job) => {
              const canEdit = access === "edit" && job.summary?.myAccess === "edit";
              return {
                job,
                jobId: job.id,
                canEdit,
                filledCapacity: job.summary?.filled,
                newApplications: job.summary?.newApplications,
                activeApplications: job.summary?.active,
                unresolvedApplications: job.summary?.unresolved,
                ownerName: job.summary?.ownerName ?? undefined,
                operations: !canEdit
                  ? []
                  : job.status === "open"
                    ? (["pause", "close"] as const)
                    : job.status === "paused"
                      ? (["open", "close"] as const)
                      : job.status === "draft"
                        ? (["open"] as const)
                        : [],
                pending: operating?.id === job.id && command.isPending,
                error: operating?.id === job.id ? operating.error : undefined,
                publicLink: (() => {
                  if (!links.data || !postings.data) return { label: "—" };
                  const posting = postingByJob.get(job.id);
                  const visibility = postingVisibility(links.data, posting, job.status);
                  return {
                    visibility,
                    label: visibilityLabel[visibility],
                    noApply: visibility === "no_apply" ? t("ats.links.noApply") : undefined,
                    closesOn:
                      isPostingVisible(visibility) && posting?.closesAt
                        ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
                            day: "numeric",
                            month: "short",
                            timeZone: member?.organizationTimezone ?? DEFAULT_TIMEZONE,
                          }).format(new Date(Date.parse(posting.closesAt) - 1))
                        : undefined,
                    path:
                      isPostingVisible(visibility) && posting
                        ? postingPath(links.data.orgSlug, posting.slug)
                        : undefined,
                  };
                })(),
              };
            })
          : []
      }
      onOperate={(id, operation) => {
        const job = uniqueJobs.get(id);
        if (!job || !orgId || command.isPending) return;
        setOperating({ id });
        command.mutate(
          {
            orgId,
            action: "set_status",
            jobId: id,
            expectedVersion: job.version,
            status: operation === "pause" ? "paused" : operation === "open" ? "open" : "closed",
          },
          {
            onSuccess: (result) =>
              setOperating(
                result.kind === "conflict"
                  ? { id, error: t("ats.jobs.operationConflict") }
                  : undefined,
              ),
            onError: () => setOperating({ id, error: t("ats.jobs.operationError") }),
          },
        );
      }}
      filters={{ scope, search, status }}
      kpis={state === "ready" ? kpis : undefined}
      banner={
        links.data?.enabled ? (
          <CareersPortalNotice
            links={links.data}
            canConfigure={canConfigure}
            timeZone={member?.organizationTimezone}
            showApplyBlock={anyNoApply}
          />
        ) : undefined
      }
      canCreate={!denied && access === "edit"}
      headerActions={canConfigure ? <ModuleSettingsButton group="recruiting" /> : undefined}
      refreshing={jobs.isFetching && !jobs.isPending}
      onFiltersChange={(next) => {
        setScope(next.scope);
        setSearch(next.search);
        if (next.status !== status)
          void navigate({ search: { status: next.status }, replace: true });
      }}
      onRetry={() => void jobs.refetch()}
      onLoadMore={jobs.hasNextPage ? () => void jobs.fetchNextPage() : undefined}
    />
  );
}
