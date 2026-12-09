import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useDeferredValue, useState } from "react";
import { JobList, type JobListFilters } from "@/components/recruiting/jobs/job-list";
import { listRecruitingJobsFn } from "@/lib/recruiting-jobs.functions";
import { jobStatusSchema, type JobListInput } from "@/lib/recruiting/contracts";
import { recruitingJobKeys } from "@/lib/recruiting/job-queries";
import { useT } from "@/lib/i18n";
import { useModuleAccess } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";

export const Route = createFileRoute("/dashboard/recruiting/jobs/")({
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
  const { lang } = useT();
  const access = useModuleAccess().recruiting;
  const orgId = session.activeOrganizationId;
  const member = session.memberships.find((membership) => membership.organizationId === orgId);
  const [scope, setScope] = useState<JobListFilters["scope"]>("assigned");
  const [search, setSearch] = useState("");
  const searchTerm = useDeferredValue(search.trim());
  const filters: JobListInput = { status, search: searchTerm || undefined };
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

  return (
    <JobList
      locale={lang}
      timeZone={member?.organizationTimezone}
      state={state}
      rows={
        state === "ready"
          ? [...uniqueJobs.values()].map((job) => ({
              job,
              href: `/dashboard/recruiting/jobs/${job.id}/applications`,
            }))
          : []
      }
      filters={{ scope, search, status }}
      createHref={!denied && access === "edit" ? "/dashboard/recruiting/jobs/new" : undefined}
      refreshing={jobs.isFetching && !jobs.isPending}
      onFiltersChange={(next) => {
        // For the pilot every visible job belongs to the actor's explicit team scope.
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
